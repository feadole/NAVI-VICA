type BrowserRecognizer = EventTarget & {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  abort(): void;
};
type Constructor = new () => BrowserRecognizer;
type Events = {
  start: Event;
  end: Event;
  error: Event & { error: string };
  result: { isFinal: boolean; results: SpeechRecognitionResult };
};

function recognitionAPI() {
  const browser = globalThis as typeof globalThis & {
    SpeechRecognition?: Constructor;
    webkitSpeechRecognition?: Constructor;
  };
  return browser.webkitSpeechRecognition ?? browser.SpeechRecognition;
}

export const recognizer = {
  isRecognitionAvailable: () => !!recognitionAPI(),
  supportsOnDeviceRecognition: () => false,
};

// Expo's web adapter attaches listeners to the previous recognition object
// before constructing the next one. Its late abort/end can then cancel the
// new turn when the user taps “Talk now”. Keep the event targets separate.
export function createRecognizer() {
  const Recognition = recognitionAPI();
  if (!Recognition) return null;
  const engine = new Recognition();
  return {
    addListener<K extends keyof Events>(name: K, fn: (event: Events[K]) => void) {
      const handler = (event: Event) => {
        if (name === "result") {
          const { results, resultIndex } = event as Event & { resultIndex: number; results: SpeechRecognitionResultList };
          const result = results[resultIndex];
          if (result?.length) fn({ isFinal: result.isFinal, results: result } as Events[K]);
        } else fn(event as Events[K]);
      };
      engine.addEventListener(name, handler);
      return { remove: () => engine.removeEventListener(name, handler) };
    },
    start({ lang, interimResults, continuous }: { lang: string; interimResults: boolean; continuous: boolean }) {
      Object.assign(engine, { lang, interimResults, continuous, maxAlternatives: 1 });
      engine.start();
    },
    abort: () => engine.abort(),
  };
}
