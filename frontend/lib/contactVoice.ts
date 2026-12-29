import { router } from "expo-router";
import { captureProfile, getState, type Contact } from "./store";

export type CallOffer = {
  choices: Contact[];
  emergency?: EmergencyOffer;
  prompt: string;
  current: () => boolean;
};
type Screen = {
  show: (offer: CallOffer | null) => void;
  dial: (number: string) => void;
  dialEmergency: (number: string) => void;
};
let screen: Screen | undefined;
let pending: CallOffer | undefined;

export function resetContactCommands() {
  pending = undefined;
  screen = undefined;
}

// A personal contact must be a full phone number. Never build links from
// dictated numbers, short codes, extension controls, URL parameters or USSD.
export function contactNumber(phone: string) {
  const digits = phone.replace(/[\s().-]/g, "");
  return /^\+?\d{7,15}$/.test(digits) ? digits : "";
}

const clean = (text: string) => text.trim().toLowerCase().replace(/[.!?]+$/, "")
  .normalize("NFKC").replace(/[’']/g, "").replace(/[\s-]+/g, " ").trim();

// Fixed choices only. Never infer the user's location from their language,
// account, phone prefix or GPS. A number is selected only at the user's request.
// Sources and coverage are in docs/emergency-calls.md.
export const emergencyNumbers = [
  ["112", "EU, Nigeria, India, Russia"], ["911", "US, Canada"], ["999", "UK"],
  ["000", "Australia"], ["192", "Brazil"], ["120", "China"], ["15", "France"],
  ["115", "Iran"], ["119", "Japan"], ["111", "New Zealand"], ["995", "Singapore"],
  ["10177", "South Africa"], ["998", "United Arab Emirates"],
] as const;
const regions = new Map<string,string>([["united states", "911"], ["usa", "911"], ["united states of america", "911"],
  ["united kingdom", "999"], ["england", "999"], ["scotland", "999"], ["wales", "999"],
  ["northern ireland", "999"], ["european union", "112"], ["uae", "998"]]);
for (const [number, label] of emergencyNumbers) {
  for (const country of label.split(", ")) regions.set(country.toLowerCase(), number);
}
export const isEmergencyNumber = (number:string) => emergencyNumbers.some(([n]) => n === number);
const digitWords = "zero one two three four five six seven eight nine".split(" ");
const spokenNumber = (number:string) => number.split("").map(n=>digitWords[Number(n)]).join(" ");
function emergencyNumber(text:string) {
  const number = text.replace(/^nine eleven$/, "911").replace(/^double one two$/, "112")
    .replace(/^one hundred (?:and )?twelve$/, "112").replace(/^triple (?:zero|oh)$/, "000")
    .replace(/^triple nine$/, "999").replace(/^fifteen$/, "15")
    .replace(/\boh\b/g, "zero").split(" ").map(part => {
      const index = digitWords.indexOf(part);
      return index < 0 ? part : String(index);
    }).join("");
  return isEmergencyNumber(number) ? number : "";
}

export type EmergencyOffer = { number:string; ambulance:boolean; expires:number };
type EmergencyTurn = { next?:EmergencyOffer; prompt:string; dial?:string };
export const emergencyFallback = "If the dialer doesn’t open, call your local emergency number directly or use Emergency SOS.";

function review(offer:EmergencyOffer):EmergencyTurn {
  const prompt = offer.number
    ? "Emergency help. If " + spokenNumber(offer.number) + " is correct here, say “confirm " +
      spokenNumber(offer.number) + "” to open your dialer, or say “cancel”."
    : "Emergency help. " + (offer.ambulance ? "I can’t send an ambulance. " : "") +
      "Call your local emergency number now. Say the number or use your phone’s Emergency SOS.";
  return {next:offer, prompt};
}

// The public sign-in screen also uses this isolated state machine. It has no
// access to stored contacts. A single utterance can never authorize a handoff.
export function emergencyCommand(raw:string, offer?:EmergencyOffer):EmergencyTurn | undefined {
  const text = clean(raw).replace(/^(?:(?:can|could|would) you |please )+/, "").replace(/,? please$/, "");
  const current = offer && offer.expires > Date.now() ? offer : undefined;
  const confirm = text.match(/^(?:confirm(?: call(?: to)?)?|open (?:the )?diall?er for) (.+)$/);
  if (confirm && (current || emergencyNumber(confirm[1]))) {
    const number = emergencyNumber(confirm[1]);
    if (current?.number && number === current.number)
      return {dial:number, prompt:"Opening your dialer. Complete the call there. " + emergencyFallback};
    if (current?.number) return {next:current,prompt:"That number didn’t match. Check it or say “change number”. No call placed."};
    if (current) return review(current);
    return {prompt:"There’s no active emergency request. Call your local emergency number directly."};
  }
  if (current) {
    if (/^(?:no|never ?mind|(?:cancel|stop)(?: (?:the )?(?:call|ambulance|request))?|(?:do not|dont) (?:call|open (?:the )?diall?er))$/.test(text))
      return {prompt:"Cancelled. I didn’t open the phone."};
    if (/^(?:yes|sure|ok|okay|confirm|repeat|open (?:the )?diall?er|call now|go ahead|do it)$/.test(text))
      return review(current);
    if (/^(?:change (?:the )?number|other numbers)$/.test(text)) return review({...current, number:""});
  }
  const urgency = text
    .replace(/^(?:help(?: me)?|i (?:cant breathe|am hurt)|im hurt)[,.! ]+(?:please )?/, "")
    .replace(/(?:,? (?:please|now|right now|immediately|urgently|asap|for (?:me|us)|to my (?:current )?location|here))+$/, "");
  const request = urgency.replace(/^(?:(?:i |we )?(?:need|want|require)|(?:he|she|someone|my (?:child|friend|mother|father|partner)) needs|(?:call|dial|ring|phone|get|send|order|request|book|dispatch|arrange)(?: me| us)?(?: for)?|i need you to call) (?:urgent(?:ly)? )?/, "");
  const match = request.match(/^(?:(?:an?|the) )?(ambulance|paramedics?|emergency services|emergency help|medical emergency)(?: in (?:the )?([a-z ]+)| (?:at|to|for) .+|[,.!] .+)?$/);
  const direct = urgency.match(/^(?:call|dial|ring|phone) (.+)$/);
  const number = emergencyNumber(direct?.[1] || urgency);
  // A number alone can also be a form answer or reading. Outside of emergency
  // help, require a call verb except for the existing 112/911/999 shortcuts.
  if (!current && !direct && number && !["112","911","999"].includes(number)) return;
  const country = match?.[2] || (current && !current.number ? urgency.replace(/^(?:im in |i am in |in )?(?:the )?/, "") : "");
  const regional = country && regions.get(country);
  const urgent = /^(?:sos|emergency|call for help|(?:i |we )?can(?:not|t) breathe|i (?:need|have) (?:a )?medical emergency)$/.test(urgency);
  if (current && !number && !regional && !match &&
      /^(?:im in |i am in |in |(?:call |dial )?[0-9 ]+$)/.test(urgency)) {
    return {next:{...current,number:""},prompt:"I can’t check that number or region. Use Emergency SOS or call local emergency services directly."};
  }
  if (!match && !urgent && !number && !regional) return;
  const ambulance = match ? !/^emergency/.test(match[1]) : current?.ambulance ?? false;
  return review({number:number || regional || "", ambulance, expires:Date.now()+60_000});
}

function role(text: string) {
  const value = clean(text).replace(/^my /, "");
  if (/^(mom|mum|mummy|mommy|mama|mother)$/.test(value)) return "mother";
  if (/^(dad|daddy|papa|father)$/.test(value)) return "father";
  return value;
}

export function dismissCall(offer = pending) {
  if (offer && pending === offer) {
    pending = undefined;
    screen?.show(null);
  }
}

export function focusContacts(handler: Screen) {
  screen = handler;
  if (pending?.current()) handler.show(pending);
  else dismissCall();
  return () => {
    if (screen === handler) {
      dismissCall();
      screen = undefined;
    }
  };
}

// Buttons pass the exact offer rendered to the user. Recheck both owner
// and contact data so an old confirmation cannot reach a changed number.
export function confirmCall(offer: CallOffer, id: string): string {
  const contact = offer.choices.find(c => c.id === id);
  const number = contact && contactNumber(contact.phone);
  const match = contact && getState().contacts.find(c => c.id === id && c.name === contact.name
    && c.relation === contact.relation && c.phone === contact.phone);
  if (!screen || pending !== offer || !offer.current() || !match || !number) {
    dismissCall(offer);
    return "That request expired. Ask me again using a saved name.";
  }
  dismissCall(offer);
  screen.dial(number);
  return "Opening your phone. Choose Call there to continue.";
}

export function handleContactRequest(raw: string, path: string): string | null | undefined {
  const text = clean(raw).replace(/^(?:vica[, ]+)?(?:please )?/, "").replace(/,? please$/, "");
  if (pending && (path !== "/sos" || !pending.current())) dismissCall();
  const urgent = emergencyCommand(text, pending?.emergency);
  if (urgent) {
    dismissCall();
    if (urgent.dial) {
      if (path !== "/sos" || !screen?.dialEmergency) return emergencyFallback;
      screen.dialEmergency(urgent.dial);
    } else if (urgent.next) {
      const validProfile = captureProfile();
      const emergency = urgent.next;
      pending = { choices:[], emergency, prompt:urgent.prompt,
        current:()=>validProfile() && Date.now() < emergency.expires };
      if (path === "/sos" && screen) screen.show(pending);
      else router.navigate("/sos");
    }
    return urgent.prompt;
  }
  if (pending?.emergency) dismissCall();
  // “Call a cab” belongs to the provider review, never a saved contact.
  if (/^call (?:me )?(?:(?:a|an|my) )?(?:taxi|cab|ride|rideshare|uber)\b/.test(text)) {
    dismissCall();
    return undefined;
  }
  if (/^open (?:the )?diall?er$/.test(text)) {
    if (!pending || !screen) return "Ask me to call a saved contact first.";
    if (pending.choices.length !== 1) return pending.prompt;
    return confirmCall(pending, pending.choices[0].id);
  }
  if (pending && /^(?:yes|ok|okay|go ahead|call them|do it)$/.test(text)) return pending.prompt;
  if (pending && /^(?:cancel(?: (?:the )?call)?|no|never ?mind|(?:do not|dont) (?:call|open (?:the )?diall?er))$/.test(text)) {
    dismissCall();
    return "Cancelled. I didn’t open the phone.";
  }
  const command = text.match(/^(?:can you |could you )?(?:call|ring|phone|dial) (?:my )?(.+)$/);
  if (!command) {
    if (text !== "repeat") dismissCall();
    return undefined;
  }
  dismissCall();
  const target = command[1].trim();
  // Reserve numbers and requests for emergency services for the SOS screen.
  if (/[\d*#+]|\b(?:emergency|sos|police|ambulance|fire brigade|fire department|help)\b/.test(target)) {
    router.navigate("/sos");
    return "I’ve opened emergency help. Choose a number yourself. Nobody has been contacted.";
  }
  const matches = getState().contacts.filter(contact => {
    const name = clean(contact.name);
    return name === target || name.split(" ")[0] === target || role(name) === role(target) ||
      (!!contact.relation && role(contact.relation) === role(target));
  });
  const choices = matches.map(c => ({ ...c }));
  let prompt: string;
  if (!choices.length) {
    prompt = "I couldn’t find that person. In My people, add their name, phone number and relationship, or edit a saved relationship.";
  } else if (choices.length > 1) {
    const names = choices.slice(0, 3).map(c => c.name).join(", ");
    prompt = "I found more than one match. " + names + (choices.length > 3 ? " and others." : ".")
      + " Say call and their full name, or choose a person on screen.";
  } else if (!contactNumber(choices[0].phone)) {
    choices.length = 0;
    prompt = "This contact needs a full phone number. Update your saved contacts before trying again.";
  } else {
    prompt = "I found " + choices[0].name + ". Say open dialer or cancel call.";
  }
  const validProfile = captureProfile();
  const expires = Date.now() + 60000;
  pending = { choices, prompt, current: () => validProfile() && Date.now() < expires };
  if (path === "/sos" && screen) screen.show(pending);
  else router.navigate("/sos");
  return prompt;
}
