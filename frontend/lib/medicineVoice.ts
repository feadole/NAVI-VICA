import { captureProfile } from "./store";

type Draft = { name: string; hour: number; minute: number };
type Action = "save" | "cancel";
type Handler = { prefill: (draft: Draft) => void; command: (action: Action) => boolean };
let focused: Handler | undefined;
let queued: { draft: Draft; current: () => boolean } | undefined;

export function resetMedicineCommands() {
  queued = undefined;
  focused = undefined;
}

// No medicine name is persisted in a route, event, or notification before
// the user explicitly confirms the draft on the Medicines screen.
export function prepareMedicine(name: string, hour: number, minute: number) {
  const draft = { name: name.trim(), hour, minute };
  if (focused) focused.prefill(draft);
  else queued = { draft, current: captureProfile() };
}

export function registerMedicine(handler: Handler) {
  focused = handler;
  const item = queued;
  queued = undefined;
  if (item?.current()) handler.prefill(item.draft);
  return () => { if (focused === handler) focused = undefined; };
}

export function handleMedicineCommand(text: string): boolean {
  const match = text.trim().match(/^(?:vica[, ]+)?(save|cancel)\s+reminder[.!?]?$/i);
  if (!match || !focused) return false;
  return focused.command(match[1].toLowerCase() === "save" ? "save" : "cancel");
}
