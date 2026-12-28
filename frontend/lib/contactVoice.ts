import { router } from "expo-router";
import { captureProfile, getState, type Contact } from "./store";

export type CallOffer = {
  choices: Contact[];
  prompt: string;
  current: () => boolean;
};
type Screen = {
  show: (offer: CallOffer | null) => void;
  dial: (number: string) => void;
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
