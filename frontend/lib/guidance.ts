import type { Point, Walk } from "./walking";

type Command = (text: string) => boolean;
let active: Command | undefined;

export function resetGuidanceCommands() {
  active = undefined;
}

// Only the focused screen can consume a voice command. A delayed blur from an
// older screen must not unregister the newly focused one.
export function registerGuidance(handler: Command) {
  active = handler;
  return () => { if (active === handler) active = undefined; };
}

export function handleGuidanceCommand(raw: string): boolean {
  const text = raw.trim().replace(/\s+/g, " ").replace(/^(?:(?:hey )?vi[ck]a[,!]? |please )+/i, "")
    .replace(/[.?!]+$/, "").replace(/,? please$/i, "");
  return !!text && !!active?.(text);
}

export function choiceIndex(text: string) {
  const ordinal = ["first", "second", "third", "fourth", "fifth"];
  const number = ["one", "two", "three", "four", "five"];
  const word = text.toLowerCase().replace(/^(?:choose|pick|select|take|use|go with|i choose|i want|let[’']s take) /, "")
    .replace(/^(?:the )?(?:option |result )?(?:number )?/, "").replace(/ one$/, "");
  return /^[1-5]$/.test(word) ? Number(word) - 1 : Math.max(ordinal.indexOf(word), number.indexOf(word));
}

export function sayDistance(meters: number) {
  if (meters < 1) return "less than one meter";
  if (meters < 1000) return Math.round(meters) + (Math.round(meters) === 1 ? " meter" : " meters");
  const km = (meters / 1000).toFixed(1);
  return km === "1.0" ? "one kilometer" : km + " kilometers";
}

// Project a fix onto the route in a local metre grid. Keep the whole foot
// polyline, since distance around a bend may differ from straight-line range.
const latMeters = 6371000 * Math.PI / 180;
const delta = (a: Point, b: Point) => ({
  x: ((b.lon - a.lon + 540) % 360 - 180) * latMeters * Math.cos(a.lat * Math.PI / 180),
  y: (b.lat - a.lat) * latMeters,
});
export function range(a: Point, b: Point) {
  const d = delta(a, b);
  return Math.hypot(d.x, d.y);
}

export type Fix = Point & { accuracy: number | null; timestamp: number };
export type Progress = {
  at: number; along: number; remaining: number; next: number; toNext: number;
  position: Point; nearEnd: boolean; accuracy: number;
};
type Match = { status: "poor" | "off" | "uncertain" } | { status: "matched"; progress: Progress };

export function makeTracker(walk: Walk) {
  const segments = walk.path.slice(1).map((end, i) => {
    const start = walk.path[i];
    const { x, y } = delta(start, end);
    return { start, x, y, length: Math.hypot(x, y) };
  });
  const length = segments.reduce((sum, s) => sum + s.length, 0);
  const distances: number[] = [];
  let total = 0;
  for (const step of walk.steps) {
    distances.push(total);
    total += step.distance;
  }
  let last: Progress | undefined;
  let furthest = 0;

  return function match(fix: Fix, now: number): Match {
    if (fix.accuracy == null || !(fix.accuracy > 0 && fix.accuracy <= 20) ||
      !Number.isFinite(fix.lat) || !Number.isFinite(fix.lon) || Math.abs(fix.lat) > 90 || Math.abs(fix.lon) > 180 ||
      !(now - fix.timestamp <= 10000 && now - fix.timestamp >= -2000) ||
      !length || !total || distances.length < 2) return { status: "poor" };
    const accuracy = fix.accuracy;
    const candidates: { gap: number; along: number }[] = [];

    let closest = Infinity, along = 0, offset = 0;
    for (const seg of segments) {
      if (!seg.length) continue;
      const { x, y } = delta(seg.start, fix);
      const t = Math.max(0, Math.min(1, (x * seg.x + y * seg.y) / (seg.length ** 2)));
      const gap = Math.hypot(x - seg.x * t, y - seg.y * t);
      const distance = (offset + seg.length * t) * total / length;
      offset += seg.length;
      if (gap <= accuracy + 12) candidates.push({gap, along: distance});
      if (gap < closest) {
        closest = gap;
        along = distance;
      }
    }
    const nearEnd = total - along <= 12 && accuracy <= 12 && range(fix, walk.path[walk.path.length - 1]) <= 14;
    if (closest > Math.max(10, accuracy + 5) && !nearEnd) return { status: "off" };
    // Two distant stretches of the same route can overlap within the GPS
    // uncertainty circle. A street crossing or a path doubling back does not
    // locate the user on either stretch, even with a small reported radius.
    if (candidates.some(c => c.gap <= Math.max(accuracy, closest + 2) &&
        Math.abs(c.along - along) > Math.max(20, 2 * accuracy))) return { status: "uncertain" };
    // Don't jump from one branch of a loop to another, skip several turns on
    // a bad fix, or keep speaking forward directions to someone walking back.
    const slack = Math.min(20, Math.max(10, accuracy + (last?.accuracy ?? 0)));
    if (last && (along < furthest - slack || along > last.along + slack + 3 * (fix.timestamp - last.at) / 1000)) {
      return { status: "uncertain" };
    }
    let next = last?.next ?? 1;
    while (next < distances.length - 1 && along > distances[next] + Math.max(3, accuracy)) next++;
    furthest = Math.max(furthest, along);
    const remaining = Math.max(0, total - along);
    last = {
      at: fix.timestamp, along, next, remaining, accuracy, toNext: Math.max(0, distances[next] - along),
      position: { lat: fix.lat, lon: fix.lon }, nearEnd,
    };
    return { status: "matched", progress: last };
  };
}

// This is progress along a mapped walking route. Never turn GPS uncertainty
// into an exact distance or step count to a physical obstacle.
export function routeDistance(meters: number, accuracy: number) {
  const quantum = accuracy <= 5 ? 5 : accuracy <= 10 ? 10 : 20;
  if (meters < quantum) return "less than " + sayDistance(quantum);
  return "about " + sayDistance(Math.round(meters / quantum) * quantum);
}

export const startsGuidance = (text: string) =>
  /^(?:(?:start|resume|continue) (?:live |my |the )?(?:guidance|navigation|walking|walk|route)|(?:let[’']?s|let us) (?:walk|go)(?: together)?|walk with me|guide me now|start walking with me)$/i.test(text);

export const askingDistance = (text: string) =>
  /^(?:how (?:much )?(?:far|farther|further|longer)(?: (?:is it|to go|left|to (?:the |my )?(?:next turn|destination|end|next step)))?|(?:what(?:’s|'s| is) (?:the )?)?distance (?:left|remaining)|where am i|how far away is (?:the |my )?(?:next turn|destination))$/i.test(text);

export function guidanceSummary(session: { message: string; progress?: Progress }) {
  const p = session.progress;
  if (!p) return session.message;
  return session.message + " The route has " + routeDistance(p.remaining, p.accuracy) +
    " left. GPS accuracy is about " + sayDistance(Math.ceil(p.accuracy)) + ".";
}

export function cue(walk: Walk, p: Progress) {
  const turn = walk.steps[p.next].instruction;
  if (p.nearEnd) return "Near the end of the route. Check your surroundings and the entrance.";
  const ahead = p.toNext < 12 || p.toNext <= p.accuracy ? "Coming up" : "In " + routeDistance(p.toNext, p.accuracy);
  const start = p.along < 10 && p.next === 1 ? walk.steps[0].instruction + ". " : "";
  if (p.next === walk.steps.length - 1) return start + ahead + ", the route ends.";
  if (p.toNext <= p.accuracy) return "Coming up, " + turn.charAt(0).toLowerCase() +
    turn.slice(1) + ". GPS can’t pinpoint this turn. Verify it before moving.";
  return start + ahead + ", " + turn.charAt(0).toLowerCase() + turn.slice(1) + ".";
}
