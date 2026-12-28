import { type AppState, setState, logEvent } from "./store";

export const LIMITS = { pulseHigh: 110, pulseLow: 45, sysHigh: 160, diaHigh: 100 };

type Reading = { pulse?: number; sys?: number; dia?: number };
type AlertListener = (kind: "pulse-high" | "pulse-low" | "bp-high", value: string) => void;
const alertListeners = new Set<AlertListener>();

// Older versions mixed generated samples and manual entries without tagging
// their origin. Preserve those records but do not present them as measurements.
export function latestReadings(state: AppState) {
  let pulse: number | null = null;
  let sys: number | null = null;
  let dia: number | null = null;
  let pulseAt: number | null = null;
  let pressureAt: number | null = null;
  for (const entry of state.vitalsLog) {
    if (entry.source !== "manual") continue;
    if (entry.pulse != null) {
      pulse = entry.pulse;
      pulseAt = entry.at;
    }
    if (entry.sys != null && entry.dia != null) {
      sys = entry.sys;
      dia = entry.dia;
      pressureAt = entry.at;
    }
  }
  return { pulse, sys, dia, pulseAt, pressureAt };
}

export function readingTime(at: number | null) {
  if (at == null) return "No reading yet";
  const date = new Date(at);
  return [date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
    date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })].join(" · ");
}

export function record(v: Reading) {
  if (v.pulse == null && v.sys == null && v.dia == null) {
    return "Enter your pulse or both blood pressure numbers.";
  }
  if ((v.sys == null) !== (v.dia == null)) {
    return "Enter both blood pressure numbers, or leave both empty.";
  }
  if ([v.pulse, v.sys, v.dia].some(n => n != null && (!Number.isInteger(n) || n < 1 || n > 999))) {
    return "Use positive whole numbers with up to three digits.";
  }
  if (v.sys != null && v.dia != null && v.sys <= v.dia) {
    return "Check the order. The top number should be higher than the bottom number.";
  }

  const at = Date.now();
  setState((s) => {
    const { pulse, sys, dia } = latestReadings(s);
    return {
      vitals: { pulse: v.pulse ?? pulse, sys: v.sys ?? sys, dia: v.dia ?? dia, at, source: "manual" },
      vitalsLog: [...s.vitalsLog.slice(-499), { ...v, at, source: "manual" }],
    };
  });

  // One check-in for this entry. No background sensor or emergency dispatch.
  if (v.pulse != null && v.pulse >= LIMITS.pulseHigh) alert("pulse-high", String(v.pulse));
  else if (v.pulse != null && v.pulse <= LIMITS.pulseLow) alert("pulse-low", String(v.pulse));
  else if ((v.sys != null && v.sys >= LIMITS.sysHigh) || (v.dia != null && v.dia >= LIMITS.diaHigh)) {
    alert("bp-high", `${v.sys}/${v.dia}`);
  }
  return null;
}

function alert(...args: Parameters<AlertListener>) {
  logEvent("health_alert", args[0]);
  alertListeners.forEach((listener) => listener(...args));
}

export function onHealthAlert(fn: AlertListener) {
  alertListeners.add(fn);
  return () => { alertListeners.delete(fn); };
}
