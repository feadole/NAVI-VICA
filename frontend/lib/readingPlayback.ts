import { useCallback, useMemo, useRef, useState } from "react";
import { Keyboard, Platform } from "react-native";
import { readingParts, setReadingActive } from "./reading";
import { speak, stop, spokenFeedback } from "./speech";
import { getState } from "./store";

const soundError = "Speech isn’t available. Check your device’s speech settings. You can still read the text below.";

export function useReadingPlayback(onPlay: () => void) {
  const [text, setText] = useState("");
  const parts = useMemo(() => readingParts(text), [text]);
  const [speed, setSpeed] = useState(() => getState().profile.voiceRate);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [message, setMessage] = useState("");
  const session = useRef(0);
  const running = useRef(false);

  const pause = useCallback(() => {
    if (!running.current) return;
    running.current = false;
    session.current++;
    setPlaying(false);
    stop();
    setReadingActive(false);
  }, []);

  function edit(value: string) {
    pause();
    setText(value);
    setIndex(0);
    setFinished(false);
    setMessage("");
  }

  function report(error: string) {
    setMessage(error);
    speak(error);
  }

  function play(start = index, rate = speed, items = parts) {
    if (!items.length) return report("Add some text or choose a photo first.");
    Keyboard.dismiss();
    onPlay();
    const id = ++session.current;
    running.current = true;
    setReadingActive(true);
    setFinished(false);
    setMessage("");
    setPlaying(true);
    function finish(error = "", done = false) {
      if (id !== session.current) return;
      running.current = false;
      setPlaying(false);
      setFinished(done);
      setMessage(error);
      setReadingActive(false);
    }
    function read(at: number) {
      if (id !== session.current) return;
      setIndex(at);
      if (Platform.OS === "web" && !globalThis.speechSynthesis) return finish(soundError);
      const options = {
        rate, force: true, private: true, intentional: true,
        onDone: () => at + 1 < items.length ? read(at + 1) : finish("", true),
        onStopped: () => finish(),
        onError: () => finish(soundError),
      };
      speak(items[at], options);
    }
    read(Math.max(0, Math.min(start, items.length - 1)));
  }

  function accept(value: string) {
    edit(value);
    if (spokenFeedback()) play(0, speed, readingParts(value));
    else { Keyboard.dismiss(); onPlay(); }
  }

  function show(at:number) {
    pause();
    setIndex(Math.max(0, Math.min(at, parts.length-1)));
    setFinished(false);
    setMessage("");
    onPlay();
  }

  function adjust(change: number) {
    const rate = Math.min(1.5, Math.max(.5, Math.round((speed + change) * 100) / 100));
    setSpeed(rate);
    if (playing) play(index, rate);
    else speak("Reading speed " + Math.round(rate * 100) + " percent.", { rate });
  }

  return { text, parts, speed, index, playing, finished, message, accept, edit, play, pause, show, adjust, report, setMessage };
}
