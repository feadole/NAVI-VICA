import * as Speech from "expo-speech";
import { Platform } from "react-native";
import { getState } from "./store";

let speaking = false;
let utterance = 0;

export function speechLanguage() {
  return getState().profile.language === "ru" ? "ru-RU" : "en-US";
}

export function speak(text: string, opts?: { rate?: number; onDone?: () => void }) {
  if (!text) return;
  stop();
  if (Platform.OS === "web" && !globalThis.speechSynthesis) {
    opts?.onDone?.();
    return;
  }
  speaking = true;
  const id = utterance;
  function finish() {
    if (id !== utterance) return;
    speaking = false;
    opts?.onDone?.();
  }
  try {
    Speech.speak(text, {
      rate: (opts?.rate ?? getState().profile.voiceRate ?? 1) * 1.02,
      pitch: 1.05,
      language: speechLanguage(),
      onDone: finish,
      onStopped: () => { if (id === utterance) speaking = false; },
      onError: finish,
    });
  } catch {
    finish();
  }
}

export function stop() {
  utterance++;
  speaking = false;
  void Speech.stop().catch(() => {});
}

export const isSpeaking = () => speaking;
