import { router } from "expo-router";
import { localReply } from "./localChat";
import { askVica } from "./api";
import { getState, setState } from "./store";
import { language, languages, introduction } from "./languages";
import { canVibrate, cue } from "./haptics";
import { handleContactRequest } from "./contactVoice";
import { handleCareRequest } from "./careVoice";
import { handleCompanionCommand } from "./companion";
import { handleServiceRequest, handleServiceAnswer } from "./serviceRequests";
import { queueGoogleMaps, requestedDestination, requestedTransit, queueDestination, wantsNearestPharmacy } from "./directions";
import { handleReaderCommand, queueReading, queueScan } from "./reading";
import { asksForDistance, handleDistanceCommand, queueDistance, stepCommand } from "./distance";
import { handleGuidanceCommand, startsGuidance } from "./guidance";
import { handleMedicineCommand, prepareMedicine } from "./medicineVoice";
import { handleCameraCommand, queueCamera, sceneRequest } from "./cameraVoice";
import { appScreenRequest, checkInMinutes, conversationRequest, parseReminder } from "./voiceCommands";
import { lastSpoken } from "./speech";

const translated:Record<string,string> = {
  stop_everything:"stop listening",sos:"emergency",repeat_last:"repeat",speak_slower:"speak slower",
  speak_faster:"speak faster",text_bigger:"bigger text",text_smaller:"smaller text",read_document:"read this",
  eyes_look:"look around",navigate_home:"take me home",navigate_stop:"stop navigation",find_pharmacy:"find a pharmacy",
  open_all:"all tools",open_account:"my account",open_health:"my health",open_settings:"settings",
  open_alarms:"medicines",open_chat:"open chat",open_nav:"navigate",go_home:"home screen",
};
const russian:Record<string,string> = {
  "прочитай это":"read this","что вокруг":"look around","покажи аптеку":"find a pharmacy",
  "ближайшая аптека":"find the nearest pharmacy","отведи меня домой":"take me home","повтори":"repeat",
  "стоп":"stop listening","навигация":"navigate","лекарства":"medicines","настройки":"settings",
  "моя учётная запись":"my account","открой чат":"open chat","помоги мне":"emergency",
  "главный экран":"home screen","который час":"what time is it","привет":"hello",
};
const languageNames:Record<string,string> = {
  en:"english", ru:"russian", tr:"turkish", ar:"arabic", fr:"french", de:"german", es:"spanish",
  pt:"portuguese", zh:"chinese", ja:"japanese", ko:"korean", hi:"hindi", it:"italian", nl:"dutch",
  sv:"swedish", pl:"polish", uk:"ukrainian", fa:"persian",
};

// Preserve the distinction between “nearest” and a general pharmacy
// search when translating commands from the existing voice packs.
const nearbyPharmacy:Record<string,string[]> = {
  ru:["найди ближайшую аптеку","где ближайшая аптека","аптека рядом"],
  tr:["en yakın eczane"], ar:["أقرب صيدلية","صيدلية قريبة"], fr:["pharmacie la plus proche"],
  de:["nächste apotheke","apotheke in der nähe"], es:["farmacia más cercana"],
  pt:["farmácia mais próxima"], zh:["最近的药店","附近的药店"], ja:["一番近い薬局","近くの薬局"],
  ko:["가까운 약국","제일 가까운 약국"], hi:["सबसे पास की दवाई की दुकान"], it:["farmacia più vicina"],
  nl:["dichtstbijzijnde apotheek"], sv:["närmaste apotek"], pl:["najbliższa apteka","apteka w pobliżu"],
  uk:["найближча аптека"], fa:["نزدیک‌ترین داروخانه"],
};

export function commandText(raw:string) {
  const text = raw.trim().toLowerCase().replace(/[.!?。！？]+$/, "");
  if (getState().profile.language === "ru" && russian[text]) return russian[text];
  if (nearbyPharmacy[getState().profile.language]?.includes(text)) return "find the nearest pharmacy";
  for (const [key, phrases] of Object.entries(language().phrases)) {
    if (translated[key] && phrases.some(p => p.toLowerCase() === text)) return translated[key];
  }
  return raw.trim();
}

export function salutation() {
  const { name } = getState().profile;
  const h = new Date().getHours(), t = language().labels;
  const part = h < 12 ? t.daypartMorning : h < 18 ? t.daypartAfternoon : t.daypartEvening;
  return t.greetHi.replace("{daypart}", part) + (name ? ", " + name : "");
}

export function greeting() {
  return salutation() + ". " + introduction();
}

type Exchange = { from: "me" | "vica"; text: string };
const choose = (lines: string[]) => lines[Math.floor(Math.random() * lines.length)];
const clock = (d:Date) => d.toLocaleTimeString(language().tts, { hour:"numeric", minute:"2-digit" });
const screenLabels: Record<string,string> = {
  "/navi-bi":"NAVI-BI drone accessory settings.", "/home":"Home", "/chat":"Chat", "/tools":"All tools", "/settings":"Settings", "/family":"Family view",
  "/read":"Reader", "/walk":"Walking directions", "/navigate":"Navigate", "/meds":"Medicines",
  "/health":"Health", "/pair":"Reading history", "/sos":"Get help", "/detect":"Camera", "/distance":"Distance. Stay in place. Say measure distance.", "/setup":"Personalize",
  "/services":"Rides and food", "/care":"Personal care", "/safety":"Safety", "/communication":"Communication",
};
export function screenLabel(path:string) {
  return screenLabels[path] || "NAVI-VICA";
}

// Actions from OCR, external links or generated answers are never executed.
// A null reply means the focused tool owns speech feedback for this command.
export async function handleUtterance(raw:string, path:string, history: Exchange[]):Promise<string|null> {
  const text = commandText(appScreenRequest(conversationRequest(raw)));
  const c = text.toLowerCase().replace(/[.!?]+$/, "").trim();
  const { profile, medicines } = getState();
  const { labels, answers } = language();
  const named = (label:string, hint:string) => profile.language === "en" ? hint : label;
  const previous = history.filter(m => m.from === "vica").at(-1)?.text;
  const contact = handleContactRequest(text, path);
  if (contact !== undefined) return contact;
  const service = handleServiceRequest(text, path);
  if (service === "open") { router.navigate("/services"); return null; }
  if (service === "handled") return null;
  const cancelCheckIn = /^(?:cancel|stop|end|dismiss) (?:my |the )?(?:safety )?check[ -]?in(?: timer)?$/.test(c);
  if (profile.checkInAt !== undefined && (cancelCheckIn || /^i(?:['’]?m| am) (?:ok|okay)$/.test(c))) {
    setState(s => ({ profile: { ...s.profile, checkInAt: undefined } }));
    return "Check-in cancelled. Nobody was contacted.";
  }
  if (path === "/navi-bi" && handleCompanionCommand(text)) return null;
  if (cancelCheckIn) return "There’s no active check-in.";
  if (/^(?:sos|help me(?: now)?|call(?: .+)?|ring .+|phone my .+|ambulance|emergency(?: .+)?|112|911|999|i fell|i need (?:some |urgent |immediate )?help(?: now| right now)?|i(?:'m|’m| am) in danger)$/.test(c)) {
    router.navigate("/sos");
    return named(labels.tileSos, "I’m here. Emergency help is open. Show a help message, text a contact or choose a number to call. Nobody has been contacted.");
  }
  if (/^(?:hey|hello|hi)(?: there)?$|^good (?:morning|afternoon|evening)$|^(?:are you (?:still )?(?:there|listening|awake)|can you (?:still )?hear me|do you hear me|anyone there|talk to me)$/.test(c))
    return named(introduction(), c==="hey" ? "Hey, what’s on your mind?" :
      /^(?:hi|hello) there$/.test(c) ? "Hi there. How can I help today?" : "I’m here. How can I help?");
  if (/^(?:how (?:do i|can i) (?:talk|speak) to you|can i (?:talk|type|chat) (?:to|with) you)$/.test(c))
    return "You can talk to me, or type a message in chat.";
  if (/^(?:can you help(?: me)?|what can i (?:say|ask)|i need (?:some )?assistance|help me use (?:vica|this app)|what do i do)$/.test(c))
    return "Try “Read this”, “Open Google Maps”, “Book a ride”, “Order food” or “I need an ambulance”.";
  if (/^(?:say (?:hello|hi)|say hello to me)$/.test(c)) return salutation() + ". How can I help?";
  if (/^(?:my )?(?:care(?: organi[sz]er)?|personal care)$/.test(c)) {
    router.navigate("/care");
    return "Care organizer. Say “open notes”, “appointments”, “health card” or “symptom log”.";
  }
  if (/^personali[sz]e(?: vica)?$/.test(c)) {
    router.navigate("/setup");
    return "Personalize VICA. The microphone is off while you edit your profile.";
  }
  const care = handleCareRequest(text);
  if (care !== undefined) return care;
  const minutes = checkInMinutes(c);
  if (minutes !== null) {
    router.navigate("/safety");
    if (minutes === "invalid") return "The timer hasn’t changed. Say “check on me in 10 minutes”. Choose 1 to 120 whole minutes.";
    const checkInAt = Date.now() + minutes * 60_000;
    setState(s => ({ profile: { ...s.profile, checkInAt } }));
    return "Check-in set for " + minutes + (minutes === 1 ? " minute." : " minutes.")
      + " Keep VICA open. Say “I’m OK” to cancel. Nobody is contacted automatically.";
  }
  if (/^(?:(?:start|use|enable|turn on) )?(?:communication|(?:live )?captions(?: and messages)?|quick speak|aac|speech to text|text to speech|show (?:a )?message|i (?:can.t|cannot) (?:hear|speak)|i am (?:deaf|hard of hearing))$/.test(c)) {
    router.navigate("/communication");
    return "Communication. Follow speech with live captions, show a message in large text or choose a phrase to speak aloud.";
  }
  if (/^(?:safety|safety tools|(?:start |set |set up |try )?(?:a )?(?:safety )?check[ -]?ins?|scam check(?:er)?|message checker|check (?:this|a|my) (?:suspicious )?(?:text|message)(?: for scams?)?|is this a scam)$/.test(c)) {
    router.navigate("/safety");
    return "Safety. Choose a check-in or check a suspicious message.";
  }
  if (/^(?:use|turn on|turn off|enable|disable|mute|unmute) (?:voice replies|typed replies|spoken replies|chat voice|read typed replies aloud)$/.test(c)
    || /^(?:(?:please )?read (?:your |my )?(?:typed |chat )?(?:answers|replies|responses) (?:aloud|out loud)|stop reading (?:typed |chat )?replies(?: aloud)?)$/.test(c)) {
    const voiceReplies = !/^(?:turn off|disable|mute|stop)/.test(c);
    setState(s=>({profile:{...s.profile,voiceReplies}}));
    return voiceReplies ? "I’ll read chat replies aloud." : "Chat replies are muted. Voice requests still get spoken answers.";
  }
  if (/^(?:turn on|turn off|enable|disable|test) (?:the )?(?:vibration|vibrations|haptics|haptic feedback)$/.test(c)) {
    if (!canVibrate()) return "Vibration isn’t supported here. You can still use spoken feedback.";
    if (c.startsWith("test")) return cue("turn",true) ? "I requested a test vibration." : "Vibration is unavailable right now.";
    const hapticFeedback = /^(turn on|enable)/.test(c);
    setState(s=>({profile:{...s.profile,hapticFeedback}}));
    return hapticFeedback ? "Vibration on." : "Vibration off.";
  }
  const requestedLanguage = c.match(/^(?:speak in|(?:change|set|switch) (?:my |the )?(?:speech )?language to) (.+)$/)?.[1];
  if (requestedLanguage) {
    const code = Object.keys(languages).find(code =>
      [code,languages[code].label.toLowerCase(),languageNames[code]].includes(requestedLanguage));
    if (!code) return "I couldn’t match that language. Open Settings for the list of available speech languages.";
    setState(s=>({profile:{...s.profile,language:code}}));
    return introduction();
  }
  const step = stepCommand(c);
  if (step !== null) {
    if (step === "invalid") return "Please say a measured step length in whole centimeters, from 10 to 150.";
    setState(s=>({profile:{ ...s.profile, stepLengthCm:step === "clear" ? undefined : step }}));
    return step === "clear" ? "Distance in meters only." : "Step length saved. " + step + " centimeters.";
  }
  if (handleDistanceCommand(c) || handleGuidanceCommand(text)) return null;
  if (queueGoogleMaps(text)) { router.navigate("/navigate"); return null; }
  if (asksForDistance(c,path)) {
    queueDistance();
    router.navigate("/distance");
    return null;
  }
  if (/^(?:is (?:it|the (?:way|path|road)) (?:safe|clear)|can i (?:walk|cross|move|step|go) (?:forward|ahead|here|now)|is it safe to (?:go|walk|cross|move|step)(?: .*)?)$/.test(c))
    return "I can’t confirm a safe path or crossing. Pause and check with your mobility aid or ask for help.";
  if (/^(?:(?:turn on|enable|turn off|disable) (?:button announcements|spoken buttons|button feedback|announce buttons)|(?:stop announcing|announce|read|say) (?:the )?button(?:s| names| labels)(?: aloud)?)$/.test(c)) {
    const announceButtons = !/^(turn off|disable|stop)/.test(c);
    setState(s=>({profile:{...s.profile,announceButtons}}));
    return "Button announcements " + (announceButtons ? "on." : "off.");
  }
  if (handleCameraCommand(text) || handleReaderCommand(text) || handleMedicineCommand(text)) return null;
  if (/^(?:go )?back$|^previous screen$/.test(c)) {
    if (router.canGoBack()) { router.back(); return "Going back."; }
    return "You’re already on the first screen.";
  }
  if (/^(?:please )?(?:say (?:it|that) again|repeat(?: that| it)?|come again)$/.test(c)) return lastSpoken() || previous || greeting();
  if (/^(where am i in the app|what screen|what page)/.test(c)) return "You’re on " + screenLabel(path) + ".";
  if (/\b(?:talk|speak|read) (slower|faster|more slowly)\b|^(slow down|speed up)$/.test(c)) {
    const slow = /slow/.test(c);
    setState({profile:{...profile,voiceRate:slow ? .85 : 1.15}});
    return slow ? "I’ll slow down." : "I’ll speak a little faster.";
  }
  if (/(bigger|larger|smaller) (text|letters)|make (?:the )?text (bigger|smaller)/.test(c)) {
    setState({profile:{...profile,textScale:/smaller/.test(c) ? 1 : 1.3}});
    return "I changed the text size on Home, in chat and in the menus.";
  }
  if (/^(?:(?:please )?(?:open|show|go to|start|launch|pair|connect|connect to) )?(?:(?:my |the )?drone|na[vy]i[ -]?(?:b|bi|bee|be|by)|navy bee|нави[ -]?би)$/.test(c)) {
    router.navigate("/navi-bi");
    return "NAVI-BI accessory settings. Choose a camera input or connect a compatible display. Keep using VICA for all your tools.";
  }
  if (/^(?:what is|who is|tell me about) navi[ -]?b(?:i|ee)?$/.test(c)) {
    return "NAVI-BI is an optional folding drone accessory. VICA runs on your phone, with or without the drone.";
  }
  if (/^(?:sign (?:me )?(?:in|up|out)|log (?:me )?(?:in|out)|login|logout|my account|open account|(?:switch|change) (?:my |the )?(?:account|profile|user)s?|register|create (?:an |a new )?account)(?: for me)?$/.test(c)) {
    router.navigate("/account");
    return "My account. The microphone is paused. Choose Switch account or Sign out.";
  }
  if (/^(read this|read it|read (?:a |the |my |that |this )?(?:label|letter|document|page|sign)|scan(?: this| (?:a |the |this |my )?(?:page|letter|text|document))?|what does (?:this|that) say)$/.test(c)) {
    queueScan(); router.navigate("/read"); return null;
  }
  const read = text.match(/^read(?: aloud| to me)?[:\s]+(.+)/i);
  if (read && !/^(?:text|aloud|to me|the reader)$/.test(read[1].toLowerCase())) {
    queueReading(/^(?:that|your last (?:reply|message))$/i.test(read[1]) && previous ? previous : read[1]);
    router.navigate("/read"); return null;
  }
  if (/^(?:open |start )?(?:read|read aloud|read text|reader|the reader|reading|ocr)$/.test(c)) {
    router.navigate("/read"); return named(labels.tileRead, "Here’s the reader. Say “read this” to scan a page or paste text to hear it.");
  }
  const draft = parseReminder(text);
  if (draft) {
    prepareMedicine(draft.name, draft.hour, draft.minute);
    router.navigate("/meds");
    const when = new Date(); when.setHours(draft.hour, draft.minute);
    return "A daily reminder for " + draft.name + " at " + clock(when) + ". Say save reminder or cancel reminder.";
  }
  if (/\b(what|when|which|list|any|have i)\b.*\b(medicines?|meds|reminders?|pills?|alarms?)\b/.test(c)) {
    const pending = medicines.filter(m => !m.takenToday).sort((a,b) => a.hour*60+a.minute-b.hour*60-b.minute);
    if (!pending.length) return medicines.length ? "Everything on your list is marked taken today." : "Your medicine list is empty. Say “remind me to take my vitamins at 8 AM” to add one.";
    return "Still on today’s list. " + pending.map(m => {
      const date = new Date(); date.setHours(m.hour,m.minute);
      return m.name + " at " + clock(date);
    }).join(". ") + ".";
  }
  if (/^(?:go (?:back )?home|back to home)$/.test(c) && path !== "/navigate" && path !== "/walk") {
    router.dismissTo("/home");
    return "Home screen. For directions to your address, say “navigate home”.";
  }
  if (/^(?:go to |open )?(?:home screen|main screen|home page|home)$/.test(c)) {
    router.dismissTo("/home"); return labels.barHome;
  }
  if (startsGuidance(c) || /^(?:guide me|plan a walk|walk with me)$/.test(c)) {
    router.navigate("/navigate");
    return "Let’s plan a walk together. Say destination, followed by a place or address.";
  }
  const transit = requestedTransit(text);
  if (transit !== null) { queueDestination(transit, "transit"); router.navigate("/navigate"); return null; }
  if (sceneRequest.test(c) || /^(?:please )?(?:start|turn on|activate|open) (?:my |the )?camera$/.test(c)) {
    queueCamera(c); router.navigate("/detect"); return null;
  }
  if (wantsNearestPharmacy(text)) {
    queueDestination("nearest pharmacy");
    router.navigate("/navigate");
    return null;
  }
  const destination = requestedDestination(text);
  if (destination !== null) {
    queueDestination(destination);
    router.navigate("/navigate");
    return named(labels.tileNav, destination ? destination === "home" && !profile.homeAddress
      ? "Enter your home address once so I can use it next time."
      : "I have " + destination + ". Say “plan a walk” or choose a map app." : "Say “destination” followed by a place or address.");
  }
  if (/\b(look around|describe (?:my|this|the)|detect|see for me|around me|in front of me|magnif\w*|camera)\b/.test(c)) {
    router.navigate("/detect"); return named(labels.tileDetect,"Look around. Say “start camera” or “read this”.");
  }
  if (/\b(medicines?|pills?|tablets?|alarms?|remind\w*|meds|i took it|taken)\b/.test(c)) {
    router.navigate("/meds"); return named(labels.tileAlarms,"Here are your medicines. You can say “remind me to take my vitamins at 8 AM”.");
  }
  if (/^(?:(?:open|show|review|show me) )?(?:my )?(?:reading history|(?:pulse|health|blood pressure|vitals?) history|readings)$/.test(c)) {
    router.navigate("/pair");
    return "Here are the readings you entered on this device.";
  }
  if (/^(?:add|save|record|log) (?:a |my )?(?:new )?(?:(?:pulse|blood pressure) )?reading$/.test(c)) {
    router.navigate({pathname:"/health",params:{add:"1"}});
    return "Enter the numbers from your device, then choose Save reading.";
  }
  if (/\b(health|pulse|blood pressure|vitals)\b/.test(c)) { router.navigate("/health"); return "Here’s your health log."; }
  if (/\b(settings?|text size|languages?|contacts?)\b/.test(c)) {
    const section = /\blanguages?\b/.test(c)?"language":/text size/.test(c)?"text":/\bcontacts?\b/.test(c)?"contacts":
      /\bvoice\b/.test(c)?"voice":/\b(?:vibration|alerts?)\b/.test(c)?"alerts":"";
    if(section) router.navigate({pathname:"/settings",params:{section}});
    else router.navigate("/settings");
    return labels.tileSettings;
  }
  if (/^(?:open |show |let’s |let's )?(?:chat|conversation|keyboard|type)$/.test(c)) { router.navigate("/chat"); return labels.tileChat; }
  if (/^(?:open |show )?(?:family|family view|carer)$/.test(c)) { router.navigate("/family"); return "Here’s the family view on this phone."; }
  if (/\b(bracelet|pair|wearable)\b/.test(c)) { router.navigate("/pair"); return "VICA can’t pair with a monitor. You can enter readings from your device or review previous entries here."; }
  if (/\b(all tools|show tools|what can you do|how do i use|how does this work|help$)\b/.test(c)) {
    router.navigate("/tools"); return "Try “read this”, “find a pharmacy”, “open chat” or “what medicines do I have?” Say “repeat” to hear that again.";
  }
  if (/^(?:what(?:.s| is)? (?:the )?time|tell me (?:the |what )?time|time|current time)\b/.test(c)) return named(choose(answers.time),"It’s {time}.").replace("{time}",clock(new Date()));
  if (/\b(what day|date|today.s date)\b/.test(c)) return named(choose(answers.date),"Today is {date}.").replace("{date}",new Date().toLocaleDateString(language().tts,{weekday:"long",month:"long",day:"numeric"}));
  if (/\b(joke|make me laugh)\b/.test(c)) return choose(answers.joke);
  if (/how are you/.test(c)) return profile.language === "en" ? "I’m here and ready to listen. How’s your day going?" : choose(answers.howareyou);
  if (/\bthanks?\b/.test(c)) return profile.language === "en" ? "You’re welcome. What else can I help with?" : choose(answers.thanks);
  if (/who are you|your name/.test(c)) return "I’m VICA. You can type or speak to me. I can show live captions, read text, plan a route or help manage daily care.";
  if (/what.s my name|what is my name/.test(c)) return profile.name ? "You asked me to call you " + profile.name + "." : "Tell me your name by saying “my name is” and your first name.";
  const name = text.match(/^(?:my name is|(?:set|change) my name to)\s+([\p{L} ’'-]{1,40})[.!]?$/iu);
  if (name) {
    setState({profile:{...profile,name:name[1].trim()}});
    return "Nice to meet you, " + name[1].trim() + ". What would you like to do?";
  }
  if (/\b(lonely|sad|upset|scared|anxious|worried|stressed)\b/.test(c)) return "I’m sorry it’s been difficult. Would you like to tell me what happened, or open your contacts to reach someone you trust?";
  if (/\b(i.m|i am|feeling|i feel) (good|great|fine|okay|happy)\b/.test(c)) return "I’m glad to hear that. What made today feel good?";
  if (/^what did i (?:just )?(say|ask)/.test(c)) return history.findLast(m => m.from === "me")?.text || "This is our first exchange.";
  if (/^(?:let.s talk|i (?:want|need) to talk|can we talk)/.test(c)) return "Of course. How has your day been so far?";
  if (handleServiceAnswer(text, path)) return null;
  if (profile.offlineChatEnabled) {
    return await localReply(raw,history) || "I couldn’t get an answer from the on-device model. My built-in commands still work.";
  }
  const ai = await askVica(raw, "We are in " + screenLabel(path) + ". Answer conversationally. You cannot perform actions.");
  if (ai?.response_text) return ai.response_text;
  if (/what made today feel good|how has your day been|how.s your day going|how are you feeling/i.test(previous || "")) {
    return "Thanks for sharing that with me. What would you like to do next? We can talk a little more or plan something together.";
  }
  if (/tell me what happened|talk a little more/i.test(previous || "")) {
    return "I’m here with you. Would it help to write down a reminder or reach someone? You can say “open contacts”.";
  }
  return "I don’t have an answer for that yet. I can read to you, plan a walk, set a reminder or tell a joke. Say “settings” to check for on-device chat.";
}
