import { router } from "expo-router";
import { localReply } from "./localChat";
import { askVica } from "./api";
import { getState, setState } from "./store";
import { language, introduction } from "./languages";
import { handleContactRequest } from "./contactVoice";
import { handleCompanionCommand } from "./companion";
import { requestedDestination, requestedTransit, queueDestination } from "./directions";
import { handleReaderCommand, queueReading, queueScan } from "./reading";
import { asksForDistance, handleDistanceCommand, queueDistance, stepCommand } from "./distance";
import { handleGuidanceCommand, startsGuidance } from "./guidance";
import { handleMedicineCommand, prepareMedicine } from "./medicineVoice";
import { handleCameraCommand, queueCamera, sceneRequest } from "./cameraVoice";
import { parseReminder } from "./voiceCommands";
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
  "ближайшая аптека":"find a pharmacy","отведи меня домой":"take me home","повтори":"repeat",
  "стоп":"stop listening","навигация":"navigate","лекарства":"medicines","настройки":"settings",
  "моя учётная запись":"my account","открой чат":"open chat","помоги мне":"emergency",
  "главный экран":"home screen","который час":"what time is it","привет":"hello",
};

export function commandText(raw:string) {
  const text = raw.trim().toLowerCase().replace(/[.!?。！？]+$/, "");
  if (getState().profile.language === "ru" && russian[text]) return russian[text];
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
  "/navi-bi":"NAVI-BI. Say try a check-in, or choose a communication setup.", "/home":"Home", "/chat":"Chat", "/tools":"All tools", "/settings":"Settings", "/family":"Family view",
  "/read":"Reader", "/walk":"Walking directions", "/navigate":"Navigate", "/meds":"Medicines",
  "/health":"Health", "/pair":"Wearable demo", "/sos":"Get help", "/detect":"Camera", "/distance":"Distance. Stay in place. Say measure distance.", "/setup":"Personalize",
};
export function screenLabel(path:string) {
  return screenLabels[path] || "NAVI-VICA";
}

// Actions from OCR, external links or generated answers are never executed.
// A null reply means the focused tool owns speech feedback for this command.
export async function handleUtterance(raw:string, path:string, history: Exchange[]):Promise<string|null> {
  const text = commandText(raw);
  const c = text.toLowerCase().replace(/[.!?]+$/, "").trim();
  const { profile, medicines } = getState();
  const { labels, answers } = language();
  const named = (label:string, hint:string) => profile.language === "en" ? hint : label;
  const previous = history.filter(m => m.from === "vica").at(-1)?.text;
  const contact = handleContactRequest(raw, path);
  if (contact !== undefined) return contact;
  if (path === "/navi-bi" && handleCompanionCommand(text)) return null;
  if (/^(?:sos|help me|call(?: .+)?|ring .+|phone my .+|ambulance|emergency(?: .+)?|112|911|999|i fell|i need help)$/.test(c)) {
    router.navigate("/sos");
    return named(labels.tileSos, "I’ve opened emergency help. Choose a number to call. Nobody has been contacted.");
  }
  const step = stepCommand(c);
  if (step !== null) {
    if (step === "invalid") return "Please say a measured step length in whole centimeters, from 10 to 150.";
    setState(s=>({profile:{ ...s.profile, stepLengthCm:step === "clear" ? undefined : step }}));
    return step === "clear" ? "Distance in meters only." : "Step length saved. " + step + " centimeters.";
  }
  if (handleDistanceCommand(c) || handleGuidanceCommand(text)) return null;
  if (asksForDistance(c,path)) {
    queueDistance();
    router.navigate("/distance");
    return null;
  }
  if (/^(?:is (?:it|the (?:way|path|road)) (?:safe|clear)|can i (?:walk|cross|move|step|go) (?:forward|ahead|here|now)|is it safe to (?:go|walk|cross|move|step)(?: .*)?)$/.test(c))
    return "I can’t confirm a safe path or crossing. Pause and check with your mobility aid or ask for help.";
  if (/^(?:turn on|enable|turn off|disable) (?:button announcements|spoken buttons|button feedback)$/.test(c)) {
    const announceButtons = /^(turn on|enable)/.test(c);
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
    return "I changed the text size on Home.";
  }
  if (/^(?:(?:please )?(?:open|show|go to|start|launch) )?(?:na[vy]i[ -]?(?:b|bi|bee|be|by)|navy bee|нави[ -]?би)$/.test(c)) {
    router.navigate("/navi-bi");
    return "NAVI-BI. This is the phone preview of your flying companion. Say “try a check-in” or “list setups”.";
  }
  if (/^(?:what is|who is|tell me about) navi[ -]?b(?:i|ee)?$/.test(c)) {
    return "NAVI-BI is a folding flying companion concept. VICA runs on the phone. Say open NAVI-BI to try its captions, voice and vibration.";
  }
  if (/\b(sign in|sign up|log in|login|log out|sign out|my account|open account|switch (?:account|profile|user)s?|change (?:account|profile|user)s?|register|create an account)\b/.test(c)) {
    router.navigate("/account");
    return "My account. The microphone is paused. Choose Switch account or Sign out.";
  }
  if (/^(read this|read it|read (?:a |the |my )?(?:label|letter|document|page|sign)|scan(?: this| (?:a |the )?(?:page|letter|text|document))?|what does (?:this|that) say)$/.test(c)) {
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
  if (/^(?:go to |open )?(?:home screen|main screen|home page|home)$/.test(c)) {
    router.dismissTo("/home"); return labels.barHome;
  }
  if (startsGuidance(c) || /^(?:guide me|plan a walk|walk with me)$/.test(c)) {
    router.navigate("/navigate");
    return "Let’s plan a walk together. Say destination, followed by a place or address.";
  }
  const transit = requestedTransit(text);
  if (transit !== null) { queueDestination(transit, "transit"); router.navigate("/navigate"); return null; }
  const destination = requestedDestination(text);
  if (destination !== null) {
    queueDestination(destination);
    router.navigate("/navigate");
    return named(labels.tileNav, destination ? destination === "home" && !profile.homeAddress
      ? "Enter your home address once so I can use it next time."
      : "I have " + destination + ". Say “plan a walk” or choose a map app." : "Say “destination” followed by a place or address.");
  }
  if (sceneRequest.test(c) || /^(?:please )?(?:start|turn on|activate|open) (?:my |the )?camera$/.test(c)) {
    queueCamera(); router.navigate("/detect"); return null;
  }
  if (/\b(look around|describe (?:my|this|the)|detect|see for me|around me|in front of me|magnif\w*|camera)\b/.test(c)) {
    router.navigate("/detect"); return named(labels.tileDetect,"Look around. Say “start camera” or “read this”.");
  }
  if (/\b(medicines?|pills?|tablets?|alarms?|remind\w*|meds|i took it|taken)\b/.test(c)) {
    router.navigate("/meds"); return named(labels.tileAlarms,"Here are your medicines. You can say “remind me to take my vitamins at 8 AM”.");
  }
  if (/\b(health|pulse|blood pressure|vitals)\b/.test(c)) { router.navigate("/health"); return "Here’s your health log."; }
  if (/\b(settings?|text size|language|contacts?)\b/.test(c)) { router.navigate("/settings"); return labels.tileSettings; }
  if (/^(?:open |show |let’s |let's )?(?:chat|conversation|keyboard|type)$/.test(c)) { router.navigate("/chat"); return labels.tileChat; }
  if (/^(?:open |show )?(?:family|family view|carer)$/.test(c)) { router.navigate("/family"); return "Here’s the family view on this phone."; }
  if (/\b(bracelet|pair|wearable)\b/.test(c)) { router.navigate("/pair"); return "Opening the wearable demo."; }
  if (/\b(all tools|show tools|what can you do|how do i use|how does this work|help$)\b/.test(c)) {
    router.navigate("/tools"); return "Try “read this”, “find a pharmacy”, “open chat” or “what medicines do I have?” Say “repeat” to hear that again.";
  }
  if (/^(?:what(?:.s| is)? (?:the )?time|tell me (?:the )?time|time|current time)\b/.test(c)) return choose(answers.time).replace("{time}",clock(new Date()));
  if (/\b(what day|date|today.s date)\b/.test(c)) return choose(answers.date).replace("{date}",new Date().toLocaleDateString(language().tts,{weekday:"long",month:"long",day:"numeric"}));
  if (/\b(joke|make me laugh)\b/.test(c)) return choose(answers.joke);
  if (/^(hello|hey|hi|good (morning|afternoon|evening))\b/.test(c)) return profile.language === "en" ? salutation()+". How are you feeling today?" : introduction();
  if (/how are you/.test(c)) return profile.language === "en" ? "I’m here and ready to listen. How’s your day going?" : choose(answers.howareyou);
  if (/\bthanks?\b/.test(c)) return profile.language === "en" ? "You’re welcome. What else can I help with?" : choose(answers.thanks);
  if (/who are you|your name/.test(c)) return "I’m VICA, your voice assistant. You can speak, type or ask me to read something aloud.";
  if (/what.s my name|what is my name/.test(c)) return profile.name ? "You asked me to call you " + profile.name + "." : "Tell me your name by saying “my name is” and your first name.";
  const name = text.match(/^my name is\s+([\p{L} ’'-]{1,40})[.!]?$/iu);
  if (name) {
    setState({profile:{...profile,name:name[1].trim()}});
    return "Nice to meet you, " + name[1].trim() + ". What would you like to do?";
  }
  if (/\b(lonely|sad|upset|scared|anxious|worried|stressed)\b/.test(c)) return "I’m sorry it’s been difficult. Would you like to tell me what happened, or open your contacts to reach someone you trust?";
  if (/\b(i.m|i am|feeling|i feel) (good|great|fine|okay|happy)\b/.test(c)) return "I’m glad to hear that. What made today feel good?";
  if (/^what did i (?:just )?(say|ask)/.test(c)) return history.findLast(m => m.from === "me")?.text || "This is our first exchange.";
  if (/^(?:let.s talk|i (?:want|need) to talk|can we talk)/.test(c)) return "Of course. How has your day been so far?";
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
