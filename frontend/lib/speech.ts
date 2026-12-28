import * as Speech from "expo-speech";
import { Platform } from "react-native";
import { getState } from "./store";
import { language } from "./languages";

type Options = {
  rate?: number; onDone?: () => void; onError?: () => void; onStopped?: () => void;
  // Explicit read-aloud and playback controls can override muted chat.
  force?: boolean; private?: boolean; silent?: boolean;
};
type SpeechEvent = { text: string; playing: boolean; private: boolean };
const listeners = new Set<(event: SpeechEvent) => void>();
export function onSpeech(fn: (event: SpeechEvent) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
let current: { options: Options; timer?: ReturnType<typeof setTimeout> } | null = null;
let last = "";
export const isSpeaking = () => !!current;
export const lastSpoken = () => last;
export const speechLanguage = () => language().tts;

function finish(kind: "onDone" | "onStopped" | "onError") {
  if (!current) return;
  const { options, timer } = current;
  clearTimeout(timer);
  current = null;
  listeners.forEach(fn => fn({ text: "", playing: false, private: !!options.private }));
  const handler = options[kind] ?? (kind === "onError" ? options.onDone : undefined);
  handler?.();
}

export function stop() {
  if (!current) return;
  try { void Speech.stop().catch(() => {}); } catch {}
  finish("onStopped");
}

export function clearSpeech() { stop(); last = ""; }

export function speak(text: string, options: Options = {}) {
  const line = text.trim();
  if (!line) { options.onDone?.(); return; }
  stop();
  if (!options.private) last = line;
  const canPlay = !options.silent && (options.force || getState().profile.voiceReplies !== false || !!options.onDone)
    && (Platform.OS !== "web" || !!globalThis.speechSynthesis);
  const item: NonNullable<typeof current> = { options };
  current = item;
  listeners.forEach(fn => fn({ text: line, playing: canPlay, private: !!options.private }));
  if (!canPlay) { finish("onError"); return; }
  const rate = options.rate ?? getState().profile.voiceRate ?? 1;
  // Split at word boundaries so long replies also play on Android and Safari.
  let rest = line;
  function next() {
    if (item !== current) return;
    if (!rest) { finish("onDone"); return; }
    let end = Math.min(rest.length, 155);
    if (end < rest.length && rest.lastIndexOf(" ", end) > 70) end = rest.lastIndexOf(" ", end);
    if (end < rest.length && /[\uD800-\uDBFF]/.test(rest[end - 1])) end--;
    const chunk = rest.slice(0, end);
    rest = rest.slice(end).trimStart();
    clearTimeout(item.timer);
    item.timer = setTimeout(() => {
      if (item !== current) return;
      void Speech.stop().catch(() => {});
      finish("onError");
    }, 8000 + chunk.length * 200 / rate);
    try {
      Speech.speak(chunk, {
        rate, language: speechLanguage(),
        onDone: next,
        onStopped: () => { if (current === item) finish("onStopped"); },
        onError: () => { if (current === item) finish("onError"); },
      });
    } catch { finish("onError"); }
  }
  next();
}
