const wake = /^(?:(?:hey|okay|ok|hi|hello|привет)[\s,.!?]+)?(?:(?:navi|navy|нави)[\s-]*)?(?:vi(?:c|k|ck)a|ve{2,3}[ -]?[ck]a|vai[ -]?[ck]a|vy[ -]?[ck]a|вика|вико|vicker|维卡|ヴィカ)(?=$|[\s,.:!?-])[\s,.:!?-]*/i;
export function extractRequest(raw:string, waiting:boolean) {
  const text = raw.trim();
  const match = text.match(wake);
  if (!match) return waiting ? null : text;
  return text.slice(match[0].length).trim();
}

// Normalize only the start of an actual user request. Keep names, addresses
// and dictated text intact. A greeting by itself is also a complete turn.
const salutation = /^(?:(?:hey|hi|hello)(?: there)?|good (?:morning|afternoon|evening))(?=$|[\s,.!?:-])[\s,.!?:-]*/i;
const polite = /^(?:please|(?:could|would|can|will) you|i(?:'d|’d| would) like (?:you )?to|i (?:want|need) you to|help me(?: to)?(?= (?:read|find|go|plan|open|set|use|check|navigate|get|call|scan|walk|change|take)\b))[\s,.!?:-]+(?=[\p{L}\d])/iu;
export function conversationRequest(raw: string): string {
  let text = raw.trim().replace(/\s+/g," ");
  for (let i=0; i<5; i++) {
    const request = extractRequest(text,false) ?? text;
    if (!request) return "hello";
    const addressed = request.replace(salutation,"").trim() || request;
    const next = /^(?:help me please|can you hear me|can you help(?: me)?)[.!?]*$/i.test(addressed)
      ? addressed : addressed.replace(polite,"").trim();
    if (!next || next === text) break;
    text = next;
  }
  if (!/^read(?:\s|:)/i.test(text)) text = text.replace(/,? please[.!?]*$/i,"");
  if (/^read (?:this|it|the (?:label|sign|page|letter|document)) (?:for me|to me|please)[.!?]*$/i.test(text)) return "read this";
  text = text.replace(/^i (?:need|want) help (?:with )?reading (?:this|it)(?: (?:label|sign|page|letter|document))?[.!?]*$/i,"read this")
    .replace(/^i (?:need|want) help (?:with )?finding /i,"find ")
    .replace(/^(?:get|i (?:need|want) help (?:with )?(?:getting|walking)) to /i,"directions to ");
  return text;
}

// Match complete app screen names before a map tool can interpret “go to
// settings” as a place search. Preserve arbitrary destinations as spoken.
const screenNames:Record<string,string> = {
  home:"home screen", "home screen":"home screen", "main menu":"home screen",
  tools:"all tools", "all tools":"all tools", menu:"all tools", features:"all tools",
  "my account":"my account", account:"my account", profile:"my account",
  preferences:"settings", settings:"settings", "voice settings":"voice settings",
  contacts:"contacts", "my people":"contacts", chat:"open chat", conversation:"open chat",
  reader:"open reader", reading:"open reader", "read text":"open reader", "text reader":"open reader",
  navigation:"navigation", directions:"navigation", maps:"navigation", navigate:"navigation",
  "drone":"navi b", "my drone":"navi b", "navi b":"navi b", "navi bi":"navi bi", "navi-bi":"navi bi", "navy b":"navi b",
  "navy bee":"navi b", "navi bee":"navi b", "navi b i":"navi bi",
  camera:"open camera", detect:"detect", "look around":"look around", distance:"open distance",
  alarms:"alarms", reminders:"medicines", medications:"medicines", medicines:"medicines",
  health:"my health", "health log":"my health", "reading history":"reading history", family:"family view", "family view":"family view",
  care:"care organizer", "care organizer":"care organizer", "care organiser":"care organizer",
  "personal care":"care organizer", "personal notes":"notes", personalize:"personalize", "personalize vica":"personalize",
  "voice and accessibility":"settings", notes:"notes", notebook:"notes", appointments:"appointments", calendar:"appointments",
  symptoms:"symptoms", "symptom log":"symptoms", "health card":"health card", "medical card":"health card",
  communication:"communication", "live captions and messages":"communication", captions:"communication", "live captions":"communication", "quick speak":"communication", aac:"communication",
  safety:"safety", "safety tools":"safety", "check-in":"safety", "check-ins":"safety", "check in":"safety",
  "scam checker":"safety", "scam check":"safety", "message checker":"safety",
  emergency:"emergency", sos:"emergency",
};
export function appScreenRequest(text:string) {
  const command = text.toLowerCase().replace(/[.!?]+$/, "");
  const target = command.match(/^(?:open|show(?: me)?|go to|switch to|bring up|take me to|launch|pull up) (?:my |the )?(.+?)(?: (?:page|screen|tab|section|tool))?(?: for me)?$/)?.[1];
  if (target === "home" && !/(?:screen|tab|page)$/.test(command) && /^(?:go to|take me to)/.test(command)) return text;
  return target && Object.prototype.hasOwnProperty.call(screenNames,target) ? screenNames[target] : text;
}

// Separate sound output from microphone input. A user may want to
// dictate a request and read the answer without broadcasting it.
export function feedbackRequest(raw:string) {
  const cmd=conversationRequest(raw).trim().toLowerCase().replace(/[.!?]+$/, "");
  if (/^(?:(?:use|switch to|enable) )?(?:text only|text-only|typing only)(?: mode)?$/.test(cmd)) return "text";
  if (/^(?:(?:turn|switch) off (?:automatic speech|speech|spoken feedback)|(?:(?:turn|switch) )?(?:automatic speech|speech|spoken feedback) off|mute spoken feedback)$/.test(cmd)) return "off";
  if (/^(?:(?:turn|switch) on (?:automatic speech|speech|spoken feedback)|(?:(?:turn|switch) )?(?:automatic speech|speech|spoken feedback) on|unmute spoken feedback)$/.test(cmd)) return "on";
  return null;
}

export const stopListening = (request:string) =>
  /^(?:stop(?: listening| the (?:mic|microphone))?|(?:turn|switch) (?:off (?:the |my )?(?:mic|microphone)|(?:the |my )?(?:mic|microphone) off)|(?:mic|microphone) off|mute (?:the |my )?(?:mic|microphone)|end (?:the |this )?(?:conversation|voice session)|go to sleep)[.!?]*$/i.test(request.trim());

export const startListening = (request:string) =>
  /^(?:start listening|listen to me|(?:mic|microphone) on|(?:turn|switch) (?:on (?:the |my )?(?:mic|microphone)|(?:the |my )?(?:mic|microphone) on)|start (?:a )?(?:conversation|voice session)|enable voice (?:input|control))[.!?]*$/i.test(request.trim());

// A partial transcript must never authorize actions or be sent to a service.
// When recognition ends without a final, only acknowledge these safe intents.
export function safeInterimReply(text:string) {
  const command = conversationRequest(text).toLowerCase().replace(/[,.!?]+$/, "");
  if (stopListening(command)) return "stop listening";
  if (/^(?:(?:(?:call|send|get|order)(?: me)?(?: for)?|i need) (?:an? )?)?ambulance$/.test(command)) return "ambulance";
  if (/^(?:(?:hey|hi|hello)(?: there)?|are you there|can you hear me|are you listening)$/.test(command)) return "hello";
  if (/^(?:i need help|help me|help|sos|emergency)$/.test(command)) return "i need help";
  return null;
}

// Speech engines may return "five" or "5". Accept only whole, unambiguous
// minutes so an invalid duration can never replace an existing check-in.
function spokenMinutes(value: string) {
  if (/^\d{1,3}$/.test(value)) return Number(value);
  const small = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
  const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
  const hundred = /^(?:one |a )?hundred(?: and)?(?: |$)/.exec(value);
  const rest = value.slice(hundred?.[0].length || 0);
  const base = hundred ? 100 : 0;
  if (!rest) return base;
  if (small.includes(rest)) return base + small.indexOf(rest);
  const words = rest.split(/[ -]/);
  if (!tens.includes(words[0]) || words.length > 2) return 0;
  const units = words.length === 2 ? small.indexOf(words[1]) : 0;
  if (units < 0 || units > 9) return 0;
  return base + (tens.indexOf(words[0]) + 2) * 10 + units;
}

export function checkInMinutes(command: string): number | "invalid" | null {
  const request = command.toLowerCase().trim().replace(/[.!?]+$/, "");
  const direct = request.match(/^(?:(?:set|start|schedule|create|add) (?:up )?(?:a |my |the )?)?(?:safety )?(?:check[ -]?in(?: timer| on me| with me)?|check on me) (?:in |for )?(.+)$/);
  const reversed = request.match(/^(?:set|start|schedule|create|add) (?:up )?(?:a |my |the )?(.+?)[ -](?:safety )?check[ -]?in(?: timer)?$/);
  const duration = direct?.[1] || reversed?.[1];
  if (!duration || (reversed && !direct && !/\bmin(?:ute)?s?\b/.test(duration))) return null;
  const count = duration.match(/^(.+?)[ -]?min(?:ute)?s?$/)?.[1];
  const minutes = count === "a" ? 1 : count ? spokenMinutes(count) : 0;
  return minutes >= 1 && minutes <= 120 ? minutes : "invalid";
}

export function parseReminder(text:string) {
  const request = text.trim().replace(/[.!?]+$/, "");
  if (!/^(?:please )?(?:remind me|(?:set|add|create) (?:a |an )?(?:reminder|alarm))\b/i.test(request)) return null;
  const time = request.match(/\b(?:at|for)\s+(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)?(?=\s|$)/i);
  if (!time || (request.match(/\b(?:at|for)\s+\d/gi)?.length ?? 0) !== 1 || /\b(tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|once|weekly|weekends?|weekdays?|hours?|minutes?|seconds?|next week|tonight|tomorrow morning)\b/i.test(request)) return null;
  let hour = Number(time[1]);
  const minute = Number(time[2] || "0");
  if (minute > 59 || hour > 23 || (time[3] && (hour < 1 || hour > 12))) return null;
  if (time[3]) hour = (hour % 12) + (time[3][0].toLowerCase() === "p" ? 12 : 0);
  const name = request.replace(time[0], " ").replace(/^(?:please )?(?:remind me|(?:set|add|create) (?:a |an )?(?:reminder|alarm))\s*/i, "")
    .replace(/\b(daily|every day)\b/gi,"").trim().replace(/^(?:for |to )?(?:take )?(?:my )?/i,"").trim();
  return name && name.length <= 100 ? {name,hour,minute} : null;
}

// A small set of non-destructive controls remains usable while a foreground
// voice session is waiting for its wake word. Never launch a new sensor,
// share anything, open an external app or approve a selection in this state.
export function focusedControl(raw: string, route: string) {
  const request = raw.trim().toLowerCase().replace(/^please /,"").replace(/[.!?]+$/, "");
  if (route === "/detect") return /^(?:stop camera|close camera|stop describing|pause descriptions|zoom in|zoom out|reset zoom|describe again|repeat description)$/.test(request);
  if (route === "/distance") return /^(?:stop measuring|stop camera|stop distance|how far|repeat distance|pause measurements)$/.test(request);
  if (route === "/walk" || route === "/navigate") return /^(?:stop navigation|stop guidance|pause guidance|pause navigation|how far to the next turn|next turn|repeat directions)$/.test(request);
  return false;
}
