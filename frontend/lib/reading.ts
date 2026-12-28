// Keep reader handoffs in memory, never in navigation history or persistent state.
// A recognized command controls playback, never the contents of the document.
export type ReaderAction = "play" | "pause" | "restart" | "next" | "previous" | "repeat" | "slower" | "faster" | "scan";
type ReaderRequest = ReaderAction | { text: string } | { image: string };
type Listener = (request: ReaderRequest) => void;
let listener: Listener | undefined;
let pending: ReaderRequest | undefined;
let photoTimer: ReturnType<typeof setTimeout> | undefined;
let photoExpires = 0;
const photoLifetime = 5000;
let active = false;
const idleListeners = new Set<() => void>();

function clearPending() {
  clearTimeout(photoTimer);
  photoTimer = undefined;
  photoExpires = 0;
  pending = undefined;
}

export function resetReader() {
  clearPending();
  const previous = listener;
  listener = undefined;
  active = false;
  previous?.("pause");
}

export function getReadingActive() { return active; }
export function setReadingActive(value: boolean) {
  if (active === value) return;
  active = value;
  if (!active) idleListeners.forEach(fn => fn());
}
export function onReaderIdle(callback: () => void) {
  idleListeners.add(callback);
  return () => { idleListeners.delete(callback); };
}
export function pauseReading() {
  if (photoExpires) clearPending();
  if (active) listener?.("pause");
}
export function registerReader(fn: Listener) {
  listener = fn;
  if (pending) {
    const request = pending;
    // A browser may suspend timers when the phone locks.
    const expired = photoExpires && Date.now() >= photoExpires;
    clearPending();
    if (!expired) fn(request);
  }
  return () => {
    if (listener === fn) {
      listener = undefined;
      setReadingActive(false);
    }
  };
}
function handoff(request: ReaderRequest) {
  clearPending();
  if (listener) listener(request);
  else {
    pending = request;
    if (typeof request === "object" && "image" in request) {
      photoExpires = Date.now() + photoLifetime;
      photoTimer = setTimeout(clearPending, photoLifetime);
    }
  }
}
export function queueReading(text: string) {
  if (text.trim()) handoff({ text });
}
export function queuePhoto(image: string) {
  if (!/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/]/.test(image)) return false;
  handoff({ image });
  return true;
}
export function queueScan() { handoff("scan"); }

const commands: [RegExp, ReaderAction][] = [
  [/^(?:pause|stop|cancel|be quiet|silence)(?: (?:reading|the reader|scan|scanning))?$/, "pause"],
  [/^(?:resume|continue|play|start)(?: reading)?$|^read(?: it| aloud| the text)?$/, "play"],
  [/^(?:start over|read from the beginning|restart(?: reading)?)$/, "restart"],
  [/^next(?: sentence| part| line| section)?$/, "next"],
  [/^(?:previous|last)(?: sentence| part| line| section)?$/, "previous"],
  [/^(?:repeat|read (?:that|it) again|say that again)$/, "repeat"],
  [/^(?:slow down|(?:read |speak )?slower)$/, "slower"],
  [/^(?:speed up|(?:read |speak )?faster)$/, "faster"],
  [/^(?:scan(?: now| again| this| (?:the )?(?:document|page|text))?|read this|take (?:a )?photo|what does this say)$/, "scan"],
];
export function handleReaderCommand(raw: string) {
  if (!listener) return false;
  const text = raw.trim().toLowerCase().replace(/\s+/g, " ")
    .replace(/^(?:hey )?(?:navi[- ]?)?vica[, ]+/, "")
    .replace(/^please /, "").replace(/[.!?]+$/, "").replace(/,? please$/, "");
  const action = commands.find(([re]) => re.test(text))?.[1];
  if (!action) return false;
  listener(action);
  return true;
}

// Short, individually replayable utterances avoid speech-service length
// limits. Keep decimals and initials intact. No OCR text is discarded.
export function readingParts(text: string) {
  const result: string[] = [];
  for (const paragraph of text.trim().split(/\r?\n+/)) {
    const words = paragraph.trim().split(/\s+/);
    let part = "";
    for (const word of words) {
      if (!word) continue;
      if (part && part.length + 1 + word.length > 170) {
        result.push(part);
        part = "";
      }
      if (word.length > 170) {
        const chars = Array.from(word);
        for (let i = 0; i < chars.length; i += 160) result.push(chars.slice(i, i + 160).join(""));
        continue;
      }
      part = part ? part + " " + word : word;
      if (/[.!?。？！][”’"')\]]?$/.test(word) && !/^(?:[A-Z]|Dr|Mr|Mrs|Ms|Prof|St)\.$/.test(word)) {
        result.push(part);
        part = "";
      }
    }
    if (part) result.push(part);
  }
  return result;
}
