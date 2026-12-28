import * as Speech from "expo-speech";
import { Platform } from "react-native";
import { getState } from "./store";
import { language } from "./languages";

type Options = {
  rate?: number; onDone?: () => void; onError?: () => void; onStopped?: () => void;
  // Explicit read-aloud and playback controls can override muted chat.
  force?: boolean; private?: boolean; silent?: boolean;
};
type SpeechEvent = { text: string; playing: boolean; private: boolean; failed?: boolean };
const listeners = new Set<(event: SpeechEvent) => void>();
export function onSpeech(fn: (event: SpeechEvent) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
type Playback = {
  options: Options;
  timer?: ReturnType<typeof setTimeout>;
  utterance?: SpeechSynthesisUtterance;
};
let current: Playback | null = null;
let last = "";
export const isSpeaking = () => !!current;
export const lastSpoken = () => last;
export const speechLanguage = () => language().tts;

function mobileWebSpeech() {
  if (Platform.OS !== "web" || typeof window === "undefined" || !window.SpeechSynthesisUtterance) return;
  // iPadOS may request desktop sites and report itself as a Mac.
  const { userAgent, maxTouchPoints } = window.navigator;
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    return window.speechSynthesis;
  }
}

// WebKit can reject speech first requested after an asynchronous camera scan
// or voice turn. Prime it during a real gesture, without starting the mic or
// adding a blank message to the conversation.
export function mountSpeechActivation() {
  const synth = mobileWebSpeech();
  if (!synth) return;
  const gestures = ["touchend", "click", "keydown"];
  function remove() {
    gestures.forEach(name => document.removeEventListener(name, activate, true));
  }
  function activate(event: Event) {
    if (!event.isTrusted || !synth || current || synth.speaking || synth.pending) return;
    if (event.type === "keydown" && !["Enter", " "].includes((event as KeyboardEvent).key)) return;
    try {
      if (synth.paused) synth.resume();
      const silent = new SpeechSynthesisUtterance(" ");
      silent.volume = 0;
      synth.speak(silent);
      remove();
    } catch { /* Try again on the next gesture if the device is busy. */ }
  }
  gestures.forEach(name => document.addEventListener(name, activate, { capture: true, passive: true }));
  return remove;
}

function release(item: Playback) {
  clearTimeout(item.timer);
  const u = item.utterance;
  if (u) {
    u.onstart = u.onend = u.onerror = null;
    item.utterance = undefined;
  }
}

function finish(kind: "onDone" | "onStopped" | "onError", failed = false) {
  if (!current) return;
  const { options } = current;
  release(current);
  current = null;
  listeners.forEach(fn => fn({ text: "", playing: false, private: !!options.private, failed }));
  const handler = options[kind] ?? (kind === "onError" ? options.onDone : undefined);
  handler?.();
}

export function stop() {
  if (!current) return;
  release(current);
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
  const item: Playback = { options };
  current = item;
  listeners.forEach(fn => fn({ text: line, playing: canPlay, private: !!options.private }));
  if (!canPlay) { finish("onError"); return; }
  const rate = options.rate ?? getState().profile.voiceRate ?? 1;
  const synth = mobileWebSpeech();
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
    release(item);
    function timeout() {
      if (item !== current) return;
      release(item);
      void Speech.stop().catch(() => {});
      finish("onError", !!synth);
    }
    function started() {
      clearTimeout(item.timer);
      item.timer = setTimeout(timeout, 8000 + chunk.length * 200 / rate);
    }
    try {
      if (synth) {
        // Expo's web adapter holds callbacks until a terminal event, which
        // WebKit may never send when playback was blocked. Own each utterance
        // so a stopped or timed-out turn cannot advance the next one.
        const u = new SpeechSynthesisUtterance(chunk);
        item.utterance = u;
        u.lang = speechLanguage();
        u.rate = rate;
        u.onstart = started;
        u.onend = next;
        u.onerror = () => { if (item === current) finish("onError", true); };
        item.timer = setTimeout(timeout, 4000);
        if (synth.paused) synth.resume();
        synth.speak(u);
        return;
      }
      started();
      Speech.speak(chunk, {
        rate, language: speechLanguage(),
        onDone: next,
        onStopped: () => { if (current === item) finish("onStopped"); },
        onError: () => { if (current === item) finish("onError"); },
      });
    } catch { if (item === current) finish("onError", !!synth); }
  }
  next();
}
