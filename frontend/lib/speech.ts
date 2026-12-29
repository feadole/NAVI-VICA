import { useSyncExternalStore } from "react";
import * as Speech from "expo-speech";
import { AccessibilityInfo, Platform } from "react-native";
import { getState } from "./store";
import { language } from "./languages";
import { clips, preferredVoice, voiceText } from "./voicePlayback";

type Options = {
  control?: boolean; locale?: string; rate?: number; onDone?: () => void; onError?: () => void; onStopped?: () => void;
  // Explicit read-aloud and playback controls can override muted chat.
  // Only an explicit Listen, Read aloud or Speak action may bypass
  // the browser preference. A forced alert still has to work visually.
  intentional?: boolean;
  force?: boolean; private?: boolean; silent?: boolean;
};
type SpeechEvent = { text: string; playing: boolean; private: boolean; failed?: boolean; control?: boolean };
const listeners = new Set<(event: SpeechEvent) => void>();
export function onSpeech(fn: (event: SpeechEvent) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
type Playback = {
  options: Options;
  pendingControl?: string;
  timer?: ReturnType<typeof setTimeout>;
  utterance?: SpeechSynthesisUtterance;
  recording?: HTMLAudioElement;
};
let current: Playback | null = null;
let last = "";
let pressed = "";
let screenReader = false;

// Keep the browser choice independent of account data so sign-in can be
// completed silently, including after a refresh or an account switch.
const feedbackKey = "navi-vica.spoken-feedback.v1";
function initialFeedback() {
  try { return Platform.OS !== "web" || localStorage.getItem(feedbackKey) !== "off"; }
  catch { return true; }
}
let feedback = initialFeedback();
const subscribers = new Set<() => void>();
export const spokenFeedback = () => feedback;
export function setSpokenFeedback(enabled:boolean) {
  feedback = enabled;
  if (!enabled) stop();
  try { if (Platform.OS === "web") localStorage.setItem(feedbackKey,enabled?"on":"off"); }
  catch { /* Still apply the choice in this session. */ }
  subscribers.forEach(fn=>fn());
}
function subscribeFeedback(fn:()=>void) {
  subscribers.add(fn);
  return ()=>{subscribers.delete(fn);};
}
export function useSpokenFeedback() {
  return useSyncExternalStore(subscribeFeedback,spokenFeedback,spokenFeedback);
}

export function mountScreenReader() {
  if (Platform.OS === "web") return;
  let mounted = true;
  void AccessibilityInfo.isScreenReaderEnabled().then(value => {
    if (mounted) screenReader = value;
  }).catch(() => {});
  const sub = AccessibilityInfo.addEventListener("screenReaderChanged", value => { screenReader = value; });
  return () => { mounted = false; sub.remove(); };
}

export const announceButtons = () => feedback && getState().profile.announceButtons !== false && !screenReader;

// Run actions immediately (camera permission, links and browser speech need
// the original gesture). A synchronous reply shares one utterance with its
// button name, without inserting that name into conversation or reader text.
export function activateControl(label: string, action: () => void) {
  if (!label || !announceButtons()) { action(); return; }
  pressed = label.trim().replace(/[.!?]+$/, "");
  try { action(); }
  finally {
    const pending = pressed;
    pressed = "";
    if (pending && (!current || current.options.control)) {
      speak(pending + ".", { force: true, private: true, control: true });
    } else if (pending && current) {
      current.pendingControl = pending;
    }
  }
}
export const isSpeaking = () => !!current;
export const lastSpoken = () => last;
export const speechLanguage = () => language().tts;

let mobilePlayer: HTMLAudioElement | undefined;
function isAppleMobile() {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  // iPadOS may request desktop sites and report itself as a Mac.
  const { userAgent, maxTouchPoints } = window.navigator;
  return /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

// WebKit can reject speech first requested after an asynchronous camera scan
// or voice turn. Prime it during a real gesture, without starting the mic or
// adding a blank message to the conversation.
export function mountSpeechActivation() {
  if (!isAppleMobile()) return;
  const synth = window.speechSynthesis;
  const gestures = ["touchend", "click", "keydown"];
  function remove() {
    gestures.forEach(name => document.removeEventListener(name, activate, true));
  }
  function activate(event: Event) {
    if (!feedback || !event.isTrusted || current || synth?.speaking || synth?.pending) return;
    if (event.type === "keydown" && !["Enter", " "].includes((event as KeyboardEvent).key)) return;
    try {
      // Safari grants playback per media element. A 10 ms silent PCM frame
      // during the gesture keeps the same element usable on later voice turns.
      if (!mobilePlayer && typeof Audio !== "undefined") {
        const player = new Audio("data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==");
        mobilePlayer = player;
        void player.play().catch(() => {
          if (player === mobilePlayer && player.src.startsWith("data:")) mobilePlayer = undefined;
        });
      }
      if (!synth || !window.SpeechSynthesisUtterance) { remove(); return; }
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
  const audio = item.recording;
  if (audio) {
    item.recording = undefined;
    audio.onplaying = audio.onerror = audio.onended = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
  const u = item.utterance;
  if (u) {
    u.onstart = u.onend = u.onerror = null;
    item.utterance = undefined;
  }
}

function finish(kind: "onDone" | "onStopped" | "onError", failed = false) {
  if (!current) return;
  const { options, pendingControl } = current;
  release(current);
  current = null;
  listeners.forEach(fn => fn({ text: "", playing: false, private: !!options.private, control: options.control, failed }));
  const handler = options[kind] ?? (kind === "onError" ? options.onDone : undefined);
  handler?.();
  if (kind === "onDone" && pendingControl && !current && announceButtons()) {
    speak(pendingControl + ".", { force:true, private:true, control:true });
  }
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
  const quiet = !feedback && !options.intentional;
  const profile = getState().profile;
  const locale = options.locale || speechLanguage();
  const control = pressed;
  pressed = "";
  const full = control && !line.toLowerCase().startsWith(control.toLowerCase()) ? control + ". " + line : line;
  const clip = Platform.OS === "web" && typeof Audio !== "undefined" && /^en(?:[-_]|$)/i.test(locale)
    && !profile.webVoice && !(profile.voiceName==="Vaika" && /\bVICA\b/i.test(full)) ? clips.get(full) : undefined;
  const canPlay = !quiet && !options.silent && (options.force || getState().profile.voiceReplies !== false || !!options.onDone)
    && (Platform.OS !== "web" || !!globalThis.speechSynthesis || !!clip);
  const item: Playback = { options };
  current = item;
  listeners.forEach(fn => fn({ text: line, playing: canPlay, control: options.control, private: !!options.private }));
  if (!canPlay) { finish(quiet ? "onDone" : "onError"); return; }
  const rate = options.rate ?? getState().profile.voiceRate ?? 1;
  const synth = Platform.OS === "web" && typeof window !== "undefined" && window.SpeechSynthesisUtterance
    ? window.speechSynthesis : undefined;
  // Split at word boundaries so long replies also play on Android and Safari.
  let rest = voiceText(full,profile.voiceName);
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
        u.lang = locale;
        const voice = preferredVoice(synth.getVoices?.() ?? [], locale, profile.webVoice);
        if(voice)u.voice=voice;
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
        rate, language: options.locale || speechLanguage(),
        onDone: next,
        onStopped: () => { if (current === item) finish("onStopped"); },
        onError: () => { if (current === item) finish("onError"); },
      });
    } catch { if (item === current) finish("onError", !!synth); }
  }
  // Keep the clip inside the same playback lifecycle as dynamic speech.
  // An old promise or audio event must never finish a newer interaction.
  if(clip) {
    try {
      const audio = mobilePlayer ?? new Audio();
      audio.src = "/voice/" + clip + ".mp3";
      item.recording = audio;
      audio.playbackRate = rate;
      let started = false;
      function fallback() {
        if(item !== current || item.recording !== audio)return;
        release(item);
        if(started || !globalThis.speechSynthesis)finish("onError", true);
        else next();
      }
      audio.onended = () => {
        if(item === current && item.recording === audio)finish("onDone");
      };
      audio.onplaying = () => {
        if(started || item !== current || item.recording !== audio)return;
        started = true;
        clearTimeout(item.timer);
        item.timer = setTimeout(fallback, 12000 / rate);
      };
      audio.onerror = fallback;
      item.timer = setTimeout(fallback, 2300);
      audio.play().catch(fallback);
      return;
    } catch {release(item);}
  }
  next();
}
