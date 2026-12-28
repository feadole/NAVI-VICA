import { useCallback, useRef, useState } from "react";
import { AppState, Keyboard, Platform } from "react-native";
import { useFocusEffect } from "expo-router";
import type { ExpoSpeechRecognitionErrorCode } from "expo-speech-recognition";
import { recognizer } from "./recognizer";
import { speechLanguage, stop } from "./speech";

type Phase = "idle" | "starting" | "listening" | "finishing";
type Session = {
  subscriptions: { remove(): void }[];
  timer?: ReturnType<typeof setTimeout>;
  started: boolean;
  text: string;
};

function errorMessage(code: ExpoSpeechRecognitionErrorCode) {
  switch (code) {
    case "not-allowed":
      return "Allow microphone and speech access in Settings, or type below.";
    case "speech-timeout":
    case "no-speech":
      return "I didn’t catch that. Try again or type below.";
    case "network":
      return "The speech service needs a connection. You can still type.";
    case "language-not-supported":
      return "Voice input is unavailable for this language. Try typing instead.";
    default:
      return "Voice input couldn’t start. Try again or type below.";
  }
}

function supported() {
  try {
    return recognizer?.isRecognitionAvailable() ?? false;
  } catch {
    return false;
  }
}

/** Capture one utterance for review. Only the Send button can run a transcript. */
export function useDictation(onText: (text: string) => void) {
  const [available] = useState(supported);
  const [phase, setPhase] = useState<Phase>("idle");
  const [preview, setPreview] = useState("");
  const [notice, setNotice] = useState("");
  const current = useRef<Session | null>(null);

  const close = useCallback((session: Session, abort: boolean) => {
    if (current.current !== session) return false;
    current.current = null;
    clearTimeout(session.timer);
    session.subscriptions.forEach((s) => s.remove());
    if (session.started && abort) {
      try { recognizer?.abort(); } catch { /* The system already stopped recording. */ }
    }
    setPhase("idle");
    setPreview("");
    return true;
  }, []);

  const cancel = useCallback(() => {
    if (current.current) close(current.current, true);
  }, [close]);

  useFocusEffect(useCallback(() => {
    const sub = AppState.addEventListener("change", (status) => {
      // The iOS permission sheet itself makes the app temporarily inactive.
      if (status === "background" || (status === "inactive" && current.current?.started)) cancel();
    });
    return () => { sub.remove(); cancel(); };
  }, [cancel]));

  async function start() {
    if (!recognizer || !available || current.current) return;
    Keyboard.dismiss();
    stop();
    setNotice("");
    setPhase("starting");
    const session: Session = { subscriptions: [], started: false, text: "" };
    current.current = session;
    function fail(code: ExpoSpeechRecognitionErrorCode) {
      if (close(session, true)) setNotice(errorMessage(code));
    }
    function complete() {
      if (!close(session, false)) return;
      if (session.text) {
        onText(session.text);
        setNotice("Check your words below, then tap Send.");
      } else {
        setNotice(errorMessage("no-speech"));
      }
    }
    try {
      // Browsers ask for permission when start() is called after a user gesture.
      if (Platform.OS !== "web") {
        const { granted } = await recognizer.requestPermissionsAsync();
        if (current.current !== session) return;
        if (!granted) return fail("not-allowed");
      }
      session.subscriptions.push(
        recognizer.addListener("start", () => {
          if (current.current === session) setPhase("listening");
        }),
        recognizer.addListener("result", ({ results }) => {
          if (current.current !== session) return;
          const text = results[0]?.transcript.trim();
          if (text) {
            session.text = text;
            setPreview(text);
          }
        }),
        recognizer.addListener("error", ({ error }) => fail(error)),
        recognizer.addListener("end", complete),
      );
      session.started = true;
      session.timer = setTimeout(() => fail("speech-timeout"), 45000);
      recognizer.start({ lang: speechLanguage(), interimResults: true, continuous: false });
    } catch {
      fail("unknown");
    }
  }

  function finish() {
    const session = current.current;
    if (!session?.started) return;
    setPhase("finishing");
    clearTimeout(session.timer);
    session.timer = setTimeout(() => {
      if (close(session, true)) setNotice(errorMessage("speech-timeout"));
    }, 5000);
    try { recognizer?.stop(); } catch { cancel(); setNotice(errorMessage("unknown")); }
  }

  return { available, phase, preview, notice, start, finish, cancel, clearNotice: () => setNotice("") };
}
