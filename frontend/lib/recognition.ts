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
  // An auth session must never treat an unfinished transcript as an answer.
  interrupted?: (text:string) => void;
};

// One active recognizer. A disposed turn can never submit its last partial
// transcript, even if the OS delivers a late result after an interruption.
export function listen(observer: Observer, localOnly = false, locale?:string) {
  const engine = createRecognizer();
  if (!engine) throw new Error("Speech unavailable");
  let alive = true;
  let started: number | undefined;
  let partial = "";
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
  function quietEnd(abort: boolean) {
    if (!close(abort)) return;
    if (partial && observer.interrupted) observer.interrupted(partial);
    else if (!partial && (started === undefined || Date.now() - started < 180)) observer.error("early-end");
    else observer.error("no-speech");
  }
  function ready() {
    if (!alive || started !== undefined) return;
    started = Date.now();
    clearTimeout(timer);
    timer = setTimeout(() => quietEnd(true), 55_000);
    observer.ready();
  }
  try {
    hooks.push(engine.addListener("start", ready));
    hooks.push(engine.addListener("result", e => {
      if (!alive) return;
      const text = e.results[0]?.transcript?.trim();
      if (!text) return;
      if (e.isFinal) { if (close()) observer.final(text); }
      else {
        ready();
        if (!alive) return;
        partial = text;
        clearTimeout(timer);
        timer = setTimeout(() => quietEnd(true), 4000);
        observer.partial(text);
      }
    }));
    hooks.push(engine.addListener("error", ({error}) => {
      if (partial && error === "no-speech") quietEnd(true);
      else fail(error);
    }));
    hooks.push(engine.addListener("end", () => quietEnd(false)));
    // Missing permission/start callbacks should not leave "Connecting" stuck.
    timer = setTimeout(() => fail("start-timeout"), 12000);
    engine.start({
      lang: locale || speechLanguage(), interimResults: true, continuous: false,
      requiresOnDeviceRecognition: localOnly,
      contextualStrings: ["NAVI-VICA", "VICA", "Navi B", "NAVI-BI", "Hey VICA", "I need help"],
    });
  } catch (e) { close(); throw e; }
  return () => { close(); };
}
