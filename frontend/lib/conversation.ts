import { AppState, Linking, Platform } from "react-native";
import { useSyncExternalStore } from "react";
import { quietDistance } from "./distance";
import { quietCamera } from "./cameraVoice";
import { clearLocalChat } from "./localChat";
import { commandText, greeting, handleUtterance, salutation, screenLabel } from "./brain";
import { allowSpeech, available, listen } from "./recognition";
import { recognizer } from "./recognizer";
import { conversationRequest, extractRequest, feedbackRequest, safeInterimReply, startListening, stopListening } from "./voiceCommands";
import { announceButtons, setSpokenFeedback, clearSpeech, isSpeaking, lastSpoken, onSpeech, speak, stop } from "./speech";
import { captureProfile, getState } from "./store";
import { getReadingActive, onReaderIdle, pauseReading } from "./reading";
import { startLockSession, stopLockSession, onLockStop, lockSessionActive } from "./lockSession";

type Phase = "idle" | "starting" | "listening" | "waiting" | "thinking" | "speaking";
type Message = { id: number; from: "vica" | "me"; text: string };
type Conversation = {
  phase: Phase; enabled: boolean; notice:string; preview:string; thread: Message[];
  latest: string; busy: boolean; lock: boolean; draft: string;
};
const fresh = (): Conversation => ({
  phase:"idle",enabled:false,notice:"",preview:"",thread:[],latest:"",busy:false,lock:false,draft:"",
});
const subscribers = new Set<() => void>();
const snapshot = () => state;
const subscribe = (fn:()=>void) => { subscribers.add(fn); return () => { subscribers.delete(fn); }; };
export const useConversation = () => useSyncExternalStore(subscribe, snapshot, snapshot);
let state = fresh();
let route = "";
let foreground = true;
let turn = 0, request = 0, count = 0, errors = 0;
let resumeUntil = 0;
let resumeOnHome = false;
let active: (()=>void) | undefined;
let next: ReturnType<typeof setTimeout> | undefined;
let announceTimer: ReturnType<typeof setTimeout> | undefined;
const audioRetry = "Audio didn’t start. Tap Listen in Chat or check your phone’s volume.";
const privateScreen = (p:string) => ["/account", "/setup", "/alarm", "/fall", "/pulse-alert"].includes(p);

function update(patch:Partial<Conversation>) {
  state = { ...state, ...patch };
  subscribers.forEach(fn => fn());
}
function append(from: Message["from"], text:string) {
  const last = state.thread.at(-1);
  if (last?.from === "vica" && from === "vica" && last.text === text) return;
  update({thread:[...state.thread.slice(-79), {from,text,id:++count}], ...(from === "vica" ? {latest:text} : {})});
}
export const editDraft = (draft:string) => update({ draft });
// Arm only after explicit, user-initiated sign-in assistance. No audio,
// credentials or recognition handlers carry over to the unlocked profile.
export function resumeVoiceAfterSignIn(enabled = true) {
  resumeUntil = enabled ? Date.now() + 90_000 : 0;
  if (!enabled) resumeOnHome = false;
}

function resumeIfReady() {
  if (!resumeOnHome || route !== "/home" || !foreground) return;
  resumeOnHome = false;
  if (!state.enabled && !state.busy) void startVoice(false,true);
}
function detach() {
  clearTimeout(next);
  turn++;
  active?.();
  active = undefined;
}
function permitted() {
  return state.enabled && !privateScreen(route) && (foreground || (state.lock && lockSessionActive()));
}
export function endVoice(notice = "") {
  detach();
  request++;
  resumeOnHome = false;
  errors = 0;
  const wasLocked = state.lock;
  update({enabled:false, lock:false, phase:"idle", busy:false, preview:"", notice});
  if (wasLocked) stopLockSession();
  quietCamera();
  quietDistance();
  pauseReading();
  stop();
}
export function clearThread() {
  endVoice();
  clearSpeech(); clearLocalChat();
  update({thread:[], draft:"", latest:""});
}
function schedule(ms=390) {
  clearTimeout(next);
  if (!permitted() || isSpeaking() || state.busy || getReadingActive() || active) return;
  const token = turn;
  next = setTimeout(() => { if (token === turn) openTurn(); }, ms);
}

function lost(code:string) {
  if (!permitted()) return;
  detach();
  if (["not-allowed","service-not-allowed","permission-denied","audio-capture","language-not-supported"].includes(code)) {
    const reason = code === "language-not-supported" ? "That language isn’t available on this device."
      : code === "audio-capture" ? "Your microphone is busy."
      : "Allow microphone and speech access in your device settings.";
    endVoice(reason + " You can type in Chat.");
    speak(state.notice, {force:true});
    return;
  }
  const quiet = code === "no-speech" || code === "speech-timeout";
  if (quiet) errors = 0;
  else if (++errors > 2) {
    const reason = code === "network" ? "Speech recognition lost its connection. Check your internet access."
      : "Speech couldn’t reconnect. Check microphone access.";
    endVoice(reason + " Tap the microphone to retry or type in Chat.");
    speak(state.notice, {force:true});
    return;
  }
  update({preview:"",phase:"starting",notice:quiet ? "" : "Reconnecting speech…"});
  schedule(quiet ? 160 : 700 * errors);
}

function openTurn() {
  if (!permitted() || isSpeaking() || state.busy || active || getReadingActive()) return;
  const token = ++turn;
  const valid = () => token === turn && permitted();
  try {
    const dispose = listen({
      ready() { if (valid()) update({phase:foreground ? "listening" : "waiting",notice:state.notice === audioRetry ? audioRetry : ""}); },
      partial(text) { if (valid() && foreground) update({preview:text}); },
      interrupted(text) {
        if (!valid()) return;
        if (!foreground) return lost("no-speech");
        detach();
        update({preview:""});
        const safe = safeInterimReply(text);
        if (safe) void send(safe,true);
        else speak("I only heard part of that. Could you say it again?",{force:true,private:true});
      },
      final(text) {
        if (!valid()) return;
        detach();
        errors = 0;
        if (stopListening(commandText(conversationRequest(text)))) {
          endVoice("Microphone off.");
          speak("Microphone off.", {private:true,force:true});
          return;
        }
        // A foreground session is a conversation until stopped, even after
        // a long silence. Only locked sessions require an explicit wake word.
        if (!foreground && extractRequest(text,true) === null) { schedule(); return; }
        void send(text, true);
      },
      error(code) { if (valid()) lost(code); },
    }, state.lock);
    if (valid()) active = dispose;
    else dispose();
  } catch { lost("unknown"); }
}

export async function startVoice(fromButton = false, greet = false) {
  if (privateScreen(route) || !foreground) return;
  if (!available()) {
    endVoice("Speech input is unavailable here. Type in Chat or use your keyboard microphone.");
    speak(state.notice, {force:true});
    return;
  }
  detach();
  pauseReading();
  stop();
  clearTimeout(announceTimer);
  const token = ++turn;
  errors = 0;
  resumeOnHome = false;
  update({enabled:true, phase:"starting", preview:"",notice:""});
  try {
    const allowed = await allowSpeech();
    if (token !== turn) return;
    if (!allowed) return lost("not-allowed");
    if (getState().profile.allowLockScreen && Platform.OS !== "web" && !state.lock) {
      let lock = false;
      try {
        if (recognizer?.supportsOnDeviceRecognition()) lock = await startLockSession();
      } catch { /* The foreground experience remains available. */ }
      if (token !== turn) { if (lock) stopLockSession(); return; }
      update({lock,notice:lock ? "" : "Screen-off speech unavailable. Keep VICA open."});
    }
    if (token === turn) {
      if (greet) speak("I’m listening. How can I help?",{force:true});
      else if (fromButton && announceButtons()) speak("Microphone on.", { force:true, private:true, control:true });
      else openTurn();
    }
  } catch { if (token === turn) lost("not-allowed"); }
}
export function pressMic() {
  if (isSpeaking() || getReadingActive()) {
    pauseReading();
    stop();
    if (state.enabled) {
      update({phase:"starting"});
      if (announceButtons()) speak("Talk now.", {force:true, private:true, control:true});
      else schedule(100);
    }
    else void startVoice(true);
  } else if (state.enabled && state.phase === "waiting") {
    detach(); update({phase:"starting"});
    if (announceButtons()) speak("Talk now.", {force:true, private:true, control:true});
    else openTurn();
  } else if (state.enabled || state.busy) {
    endVoice("Microphone off.");
    if (announceButtons()) speak("Microphone off.", {force:true,private:true,control:true});
  }
  else void startVoice(true);
}

export function replay(text = lastSpoken() || greeting()) {
  pauseReading();
  speak(text,{force:true,intentional:true});
}

export async function send(raw:string, byVoice = false) {
  const text = raw.trim();
  if (!text || state.busy || privateScreen(route)) return;
  detach();
  clearTimeout(announceTimer);
  stop();
  const id = ++request;
  const valid = captureProfile();
  const history = state.thread;
  const cmd = commandText(conversationRequest(text)).toLowerCase().replace(/[.!?]+$/,"");
  const preference = foreground && feedbackRequest(text);
  if (preference) {
    if (!byVoice) editDraft("");
    append("me",text);
    const line = preference === "text" ? "Microphone and automatic speech off. Type in Chat or on Home." :
      preference === "off" ? "Automatic speech off. Replies will appear on screen." : "Spoken feedback on.";
    if (preference === "text") endVoice(route === "/home" || route === "/chat" ? "" : line);
    setSpokenFeedback(preference === "on");
    speak(line, {force:true});
    return;
  }
  if (stopListening(cmd)) {
    endVoice("Microphone off."); editDraft(""); speak("Microphone off.", {force:byVoice}); return;
  }
  if (foreground && startListening(cmd)) {
    append("me",text);
    if (!byVoice) editDraft("");
    if (!state.enabled) await startVoice(false,true);
    else speak("I’m listening. How can I help?",{force:true});
    return;
  }
  update({busy:true,phase:"thinking",preview:"",notice:"",...(!byVoice ? {draft:""} : {})});
  try {
    // A locked phone should never disclose personal data or approve actions.
    if (!foreground) {
      const safe = /^(?:what time is it|time|what day is it|date|tell me a joke)$/i.test(cmd);
      const line = safe ? await handleUtterance(cmd,"",[]) : "Please unlock your phone and open VICA for that request.";
      if (id === request && valid() && line) speak(line,{private:true,force:true});
      return;
    }
    append("me",text);
    const result = await handleUtterance(text,route,history);
    if (id !== request || !valid() || !foreground) return;
    if (result) speak(result, {
      force: byVoice,
    });
  } catch {
    if (id === request && valid()) speak("I couldn’t finish that. Try again or say “all tools”.");
  } finally {
    if (id === request) {
      update({busy:false,phase:isSpeaking() ? "speaking" : state.enabled ? "starting" : "idle"});
      schedule();
    }
  }
}

export function changeScreen(path:string) {
  route = path;
  clearTimeout(announceTimer);
  resumeIfReady();
  if (privateScreen(path)) {
    if (state.enabled || state.busy || isSpeaking()) {
      const announce = state.enabled || state.busy;
      endVoice();
      if (announce && foreground && path === "/account") {
        speak("Account. The microphone is off for privacy.", { private:true, force:true });
      }
    }
    return;
  }
  if (state.enabled && !isSpeaking() && !getReadingActive()) {
    const token = turn;
    announceTimer = setTimeout(() => {
      if (token === turn && !state.busy && !isSpeaking() && !getReadingActive()) speak(screenLabel(path));
    }, 240);
  }
}
export function mountConversation() {
  foreground = AppState.currentState !== "background";
  resumeOnHome = foreground && Date.now() < resumeUntil;
  resumeUntil = 0;
  const initial = greeting();
  update({ ...fresh(),latest:initial });
  append("vica", initial);
  const speechOff = onSpeech(e => {
    if (e.text) {
      detach();
      if (!e.private && foreground && !privateScreen(route)) append("vica",e.text);
      update({preview:"",phase:e.playing && !e.control ? "speaking" : state.enabled ? "starting" : "idle"});
    } else {
      update({phase:state.enabled ? "starting" : "idle",
        ...(e.failed && !e.private ? {notice:audioRetry} : {})});
      schedule();
    }
  });
  const readerOff = onReaderIdle(() => schedule());
  const lockOff = onLockStop(() => endVoice("Microphone off."));
  const status = AppState.addEventListener("change", s => {
    if (s === "background") {
      foreground = false;
      if (!state.lock || !lockSessionActive()) endVoice(state.enabled ? "Voice paused while away." : "");
      else {
        // Cancel foreground audio and discard any utterance spanning the lock.
        detach(); request++;
        pauseReading(); stop();
        update({busy:false, preview:"",phase:"waiting"});
        schedule();
      }
    } else if (s === "active") {
      const returning = !foreground;
      foreground = true;
      if (returning && state.lock) detach();
      if (state.lock && !lockSessionActive()) endVoice();
      else schedule();
    }
  });
  resumeIfReady();
  // Browsers often require an explicit gesture for speech. The greeting has
  // its own playback button and never requests microphone permission.
  const token = turn;
  const initialUrl = Platform.OS !== "web" ? Linking.getInitialURL().catch(() => "unknown") : null;
  const canGreet = () => foreground && route === "/home" && !state.enabled && !state.busy && count === 1;
  const greetingTimer = setTimeout(async () => {
    const launch = await initialUrl;
    if (token !== turn || !canGreet()) return;
    if (Platform.OS === "web") {
      if (!announceButtons() || isSpeaking() || getReadingActive() || getState().profile.voiceReplies === false) return;
      const welcome = getState().profile.language === "en" ? salutation() + ". How can I help today?" : initial;
      speak(welcome, { private: true });
    } else if (getState().profile.listenOnLaunch && !launch) {
      const message = initial + " I’ll start listening now. Say stop listening to finish.";
      const launchRequest = request;
      speak(message, { private: true, force: true, onDone() {
        if (canGreet() && request === launchRequest) void startVoice();
      }, onError() { update({ notice: "Tap the microphone when you’re ready." }); } });
    } else speak(initial);
  },650);
  return () => {
    clearTimeout(greetingTimer); clearTimeout(announceTimer);
    status.remove(); speechOff(); lockOff(); readerOff();
    endVoice(); clearSpeech(); clearLocalChat(); update(fresh()); count = 0;
  };
}
