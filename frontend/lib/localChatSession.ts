import { captureProfile, getState, setState } from "./store";

export type ModelMessage = { role: "system" | "user" | "assistant"; content: string };
type Inference = (messages: ModelMessage[], signal: AbortSignal) => Promise<string | null>;
type Status = {
  phase: "idle" | "checking" | "downloading" | "verifying";
  progress: number; note: string; installed: boolean;
};
const listeners = new Set<() => void>();
let status: Status = { phase: "idle", progress: 0, note: "", installed: false };
export function report(patch: Partial<Status>) {
  status = { ...status, ...patch };
  listeners.forEach(fn => fn());
}
export const getOfflineStatus = () => status;
export function subscribeOffline(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

let setup: AbortController | undefined;
let request: AbortController | undefined;
let previous: { owner: () => boolean; messages: ModelMessage[] } | undefined;
export function cancelDownload() {
  setup?.abort();
  setup = undefined;
  report({ phase: "idle", progress: 0, note: "" });
}
export function clearLocalChat() {
  previous = undefined;
  request?.abort();
  request = undefined;
  cancelDownload();
}
export function disableOffline() {
  clearLocalChat();
  setState(s => ({ profile: { ...s.profile, offlineChatEnabled: false } }));
}

export async function enableWith(prepare: (signal: AbortSignal) => Promise<string | null>) {
  if (setup) return;
  clearLocalChat();
  const current = captureProfile();
  const job = new AbortController();
  setup = job;
  report({ phase: "checking", note: "Checking this device…" });
  try {
    const reason = await prepare(job.signal);
    if (job.signal.aborted || !current()) return;
    if (reason) report({ note: reason });
    else {
      setState(s => ({ profile: { ...s.profile, offlineChatEnabled: true } }));
      report({ note: "" });
    }
  } catch {
    if (!job.signal.aborted && current()) report({ note: "Couldn’t prepare the model. Check storage and connectivity, then try again." });
  } finally {
    if (setup === job) {
      setup = undefined;
      report({ phase: "idle", progress: 0 });
    }
  }
}

const instruction = "You are VICA. Give a short spoken answer in the user’s language. You can only converse. Never claim to take actions, make calls or see surroundings. Do not give medical or safety directions.";
const clean = (text: string) => text.replace(/<\|[^>]*\|>/g, "").trim();

export function createResponder(infer: Inference) {
  return async function localReply(raw: string, _history: { from: "me" | "vica"; text: string }[]): Promise<string | null> {
    const text = clean(raw).slice(0, 650);
    if (!text || !getState().profile.offlineChatEnabled || request || setup) return null;
    const current = captureProfile();
    const job = new AbortController();
    request = job;
    // Never include pre-consent chat, contact lists, health records or profile
    // data. Context is one opted-in exchange held in RAM for this account.
    const question: ModelMessage = { role: "user", content: text };
    const messages: ModelMessage[] = [
      { role: "system", content: instruction },
      ...(previous?.owner() ? previous.messages : []),
      question,
    ];
    const timer = setTimeout(() => job.abort(), 25000);
    try {
      const stopped = new Promise<null>(resolve => job.signal.addEventListener("abort", () => resolve(null), { once: true }));
      const result = await Promise.race([infer(messages, job.signal), stopped]);
      if (!result || job.signal.aborted || !current() || !getState().profile.offlineChatEnabled) return null;
      const answer = clean(result).slice(0, 650);
      if (!answer) return null;
      previous = { owner: current, messages: [question, { role: "assistant", content: answer }] };
      return answer;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      if (request === job) request = undefined;
    }
  };
}
