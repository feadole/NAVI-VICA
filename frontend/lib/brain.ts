import { router } from "expo-router";
import { askVica } from "./api";
import { speak } from "./speech";
import { getState } from "./store";
import { requestedDestination, queueDestination } from "./directions";

export type BrainReply = { text: string };

const commands = [
  [/\b(home screen|main screen)\b/, "/home", "Here’s your home screen."],
  [/\b(look around|describe|detect|see for me|around me|magnif\w*)\b/, "/detect", "Here’s the camera tool."],
  [/\b(medicines?|pills?|tablets?|alarms?|remind\w*|meds|i took it|taken)\b/, "/meds", "Check your medicines here. Select a dose to mark it taken."],
  [/\b(health|pulse|blood pressure|heart|vitals)\b/, "/health", "Here’s your health log."],
  [/\b(settings?|voice|text size|language|contacts?)\b/, "/settings", "Here are your settings."],
  [/\b(chat|type|keyboard)\b/, "/chat", "You can type a message here."],
  [/\b(family|carer|caretaker|looking after)\b/, "/family", "Here’s the family view on this phone."],
  [/\b(bracelet|pair|watch|band|cuff)\b/, "/pair", "Opening the wearable demo."],
  [/\b(all tools|show tools|what can you do)\b/, "/tools", "Here’s what I can help with."],
] as const;

// Only open a review screen. A transcript never makes a call, shares a
// location, selects a business or records a medicine as taken.
export async function handleUtterance(raw: string, voiceEnabled = () => true): Promise<BrainReply> {
  const c = raw.toLowerCase().trim();
  const reply = (text: string) => {
    if (voiceEnabled()) speak(text);
    return { text };
  };
  if (/\b(sos|emergency|ambulance|help me|call|ring|phone my)\b|^(?:112|911|999)[.!?]?$/.test(c)) {
    router.navigate("/sos");
    return reply("Choose whom to call. No call has been made.");
  }
  const destination = requestedDestination(raw);
  if (destination !== null) {
    queueDestination(destination);
    router.navigate("/navigate");
    return reply(destination ? "Check your destination and choose a map." : "Where would you like to go?");
  }
  for (const [pattern, path, text] of commands) {
    if (pattern.test(c)) {
      if (path === "/home") router.dismissTo("/home");
      else router.navigate(path);
      return reply(text);
    }
  }

  if (/\b(hello|hi|hey|good (morning|afternoon|evening))\b/.test(c)) {
    const name = getState().profile.name;
    return reply(`Hello${name ? ", " + name : ""}! How can I help?`);
  }
  if (/how are you/.test(c)) return reply("I’m ready to help. How are you today?");
  if (/\bthanks?\b/.test(c)) return reply("You’re welcome.");
  if (/\btime\b/.test(c)) return reply(`It’s ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`);
  if (/\b(what day|date|today)\b/.test(c)) return reply(`Today is ${new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}.`);

  const ai = await askVica(raw);
  return reply(ai?.response_text || "I didn’t understand that. Try “Find a pharmacy”, “Show my medicines” or “All tools”.");
}
