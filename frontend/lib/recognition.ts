import { Platform } from "react-native";
import { createRecognizer, recognizer } from "./recognizer";
import { speechLanguage } from "./speech";

export function available() {
  try { return recognizer?.isRecognitionAvailable() ?? false; }
  catch { return false; }
}

export async function allowSpeech() {
  if (!recognizer || !available()) return false;
  return Platform.OS === "web" || (await recognizer.requestPermissionsAsync()).granted;
}

type Observer = {
  ready: () => void;
  partial: (text: string) => void;
  final: (text: string) => void;
  error: (reason: string) => void;
};

// One active recognizer. A disposed turn can never submit its last partial
// transcript, even if the OS delivers a late result after an interruption.
export function listen(observer: Observer, localOnly = false) {
  const engine = createRecognizer();
  if (!engine) throw new Error("Speech unavailable");
  let alive = true;
  let timer: ReturnType<typeof setTimeout>;
  const hooks: {remove():void}[] = [];
  function close(abort = true) {
    if (!alive) return false;
    alive = false;
    clearTimeout(timer);
    hooks.forEach(h => h.remove());
    if (abort) { try { engine?.abort(); } catch {} }
    return true;
  }
  function fail(reason:string) {
    if (close()) observer.error(reason);
  }
  try {
    hooks.push(engine.addListener("start", () => { if (alive) observer.ready(); }));
    hooks.push(engine.addListener("result", e => {
      if (!alive) return;
      const text = e.results[0]?.transcript.trim();
      if (!text) return;
      if (e.isFinal) { if (close()) observer.final(text); }
      else observer.partial(text);
    }));
    hooks.push(engine.addListener("error", ({error}) => fail(error)));
    hooks.push(engine.addListener("end", () => {
      if (close(false)) observer.error("no-speech");
    }));
    timer = setTimeout(() => fail("speech-timeout"), 55000);
    engine.start({
      lang: speechLanguage(), interimResults: true, continuous: false,
      requiresOnDeviceRecognition: localOnly,
      contextualStrings: ["NAVI-VICA", "VICA", "Navi B", "NAVI-BI"],
    });
  } catch (e) { close(); throw e; }
  return () => { close(); };
}
