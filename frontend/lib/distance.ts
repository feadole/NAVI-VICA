import type { DepthReading } from "./depthReading";
export type Surface = { meters: number; timestampMs: number };
export function fresh(point: Surface | undefined, now: number): point is Surface {
  return !!point && point.meters >= .25 && point.meters <= 5 && Number.isFinite(point.meters)
    && now >= point.timestampMs && now - point.timestampMs <= 750;
}

// Require three distinct, recent and consistent depth readings. A sudden
// change, missed frame or loss of tracking invalidates the displayed number.
export function makeSurfaceTracker() {
  let samples: Surface[] = [];
  return (reading: DepthReading, now: number): Surface | undefined => {
    if (reading.status !== "measured" || !fresh(reading, now)) {
      samples = [];
      return;
    }
    const last = samples.at(-1);
    if (last && last.timestampMs >= reading.timestampMs) { samples = []; return; }
    samples = samples.filter(p => fresh(p, now) && Math.abs(p.meters-reading.meters) <= Math.max(.08,reading.meters*.05));
    samples = [...samples.slice(-2),reading];
    if (samples.length < 3) return;
    const meters = samples.map(p=>p.meters).sort((a,b)=>a-b)[1];
    return { meters, timestampMs: reading.timestampMs };
  };
}

export function validStep(cm: number | undefined): cm is number {
  return typeof cm === "number" && Number.isInteger(cm) && cm >= 10 && cm <= 150;
}

// No population-average step size. Only an explicit measurement in cm
// can turn on step equivalents for this profile.
export function stepCommand(text: string) {
  const request = text.trim().toLowerCase().replace(/[.!?]+$/, "");
  if (/^(?:use (?:meters|metres) only|(?:clear|remove) (?:my )?step length)$/.test(request)) return "clear";
  const match = request.match(/^(?:(?:set|change) (?:my )?step length to|my step length is) (.+)$/);
  if (!match) return null;
  const length = match[1].match(/^([0-9]{1,3}|[a-z]+(?:[ -][a-z]+)?)\s*(?:cm|centimeters?|centimetres?)$/);
  if (!length) return "invalid";
  const [big,small] = length[1].split(/[ -]/);
  const tens = ["","","twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"];
  const ones = ["","one","two","three","four","five","six","seven","eight","nine"];
  const cm = /^\d+$/.test(big) ? Number(big) :
    tens.includes(big) && (!small || ones.includes(small)) ? tens.indexOf(big)*10 + ones.indexOf(small || "") : 0;
  return validStep(cm) ? cm : "invalid";
}

export function distanceWords(point: Surface | undefined, cm: number | undefined, now: number) {
  if (!fresh(point, now)) return "No reliable distance. Hold the phone steady and check your surroundings.";
  const meters = point.meters.toFixed(1);
  const close = point.meters <= 1;
  let line = (close ? "Close surface. Pause. " : "") + "Center of view, about " + meters + " meters from the camera.";
  if (validStep(cm)) {
    const count = point.meters * 100 / cm;
    if (count < .75) line += " Less than one of your step lengths.";
    else {
      const steps = Math.round(count * 2) / 2;
      line += steps === 1 ? " About one of your step lengths." : " About " + steps + " of your step lengths.";
    }
  }
  return line;
}

export function asksForDistance(text: string, route: string) {
  const request = text.trim().toLowerCase().replace(/^please /,"").replace(/[.!?]+$/, "");
  if (route === "/walk" && /^(?:how (?:far|close)|how many steps)/.test(request)) return false;
  return /^(?:(?:open|start|check|measure|tell me|what is|what['’]s) (?:the )?(?:distance|range)(?: to (?:it|this|that|the object))?|measure this|how (?:far|close)(?: away)? is (?:it|this|that|the object)(?: from me)?|how many steps (?:to (?:this|that|it)|away))$/.test(request) ||
    (["/detect","/distance"].includes(route) && /^(?:how (?:far|close)(?: away)?|how many steps|distance|how (?:far|close)(?: away)? is (?:the |that |this )?.{1,40})$/.test(request));
}

type Handler = (cmd: "start" | "stop" | "read" | "quiet") => void;
let listener: Handler | undefined;
let pendingUntil = 0;
export function resetDistanceCommands() {
  pendingUntil = 0;
  const previous = listener;
  listener = undefined;
  previous?.("quiet");
}
export function queueDistance() { pendingUntil = Date.now()+5000; }
export function registerDistance(next: Handler) {
  listener = next;
  const launch = Date.now() < pendingUntil;
  pendingUntil = 0;
  if (launch) next("start");
  return () => { if (next === listener) listener = undefined; };
}
export function quietDistance() { listener?.("quiet"); }
export function handleDistanceCommand(line: string) {
  if (!listener) return false;
  const text = line.toLowerCase().replace(/[.!?]+$/, "").trim();
  if (/^(?:stop|pause|close|end) (?:distance|measurement[s]?|measuring|camera|distance check)$/.test(text)) listener("stop");
  else if (/^(?:repeat|repeat distance|read distance|check again|how far|how close|how many steps)$/.test(text)) listener("read");
  else if (asksForDistance(text,"/distance") || /^(?:start measuring|measure again)$/.test(text)) listener("start");
  else return false;
  return true;
}
