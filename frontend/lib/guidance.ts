import type { Point, Walk } from "./walking";

type Command = (text: string) => boolean;
let active: Command | undefined;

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
  const word = text.toLowerCase().replace(/^(?:choose|pick|select|take|use) /, "")
    .replace(/^(?:the )?(?:option |result )?(?:number )?/, "").replace(/ one$/, "");
  return /^[1-5]$/.test(word) ? Number(word) - 1 : Math.max(ordinal.indexOf(word), number.indexOf(word));
}

export function sayDistance(meters: number) {
  return meters < 1000 ? Math.round(meters) + " meters" : (meters / 1000).toFixed(1) + " kilometers";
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
  position: Point; nearEnd: boolean;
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

  return function match(fix: Fix, now: number): Match {
    if (fix.accuracy == null || !(fix.accuracy >= 0 && fix.accuracy <= 20) ||
      !(Math.abs(fix.lat) <= 90 && Math.abs(fix.lon) <= 180) ||
      !(Math.abs(now - fix.timestamp) <= 15000) || !length || !total) return { status: "poor" };

    let closest = Infinity, along = 0, offset = 0;
    for (const seg of segments) {
      if (!seg.length) continue;
      const { x, y } = delta(seg.start, fix);
      const t = Math.max(0, Math.min(1, (x * seg.x + y * seg.y) / (seg.length ** 2)));
      const gap = Math.hypot(x - seg.x * t, y - seg.y * t);
      const distance = (offset + seg.length * t) * total / length;
      offset += seg.length;
      if (gap < closest) {
        closest = gap;
        along = distance;
      }
    }
    if (closest > Math.max(20, fix.accuracy + 10)) return { status: "off" };
    // Don't jump from one branch of a loop to another, skip several turns on
    // a bad fix, or keep speaking forward directions to someone walking back.
    if (last && (along < last.along - 20 || along > last.along + 25 + 3 * (fix.timestamp - last.at) / 1000)) {
      return { status: "uncertain" };
    }
    let next = last?.next ?? 1;
    while (next < distances.length - 1 && along > distances[next] + 3) next++;
    const remaining = Math.max(0, total - along);
    const nearEnd = remaining <= 12 && fix.accuracy <= 12 &&
      range(fix, walk.path[walk.path.length - 1]) <= 14;
    last = {
      at: fix.timestamp, along, next, remaining, toNext: Math.max(0, distances[next] - along),
      position: { lat: fix.lat, lon: fix.lon }, nearEnd,
    };
    return { status: "matched", progress: last };
  };
}

export function cue(walk: Walk, p: Progress) {
  const turn = walk.steps[p.next].instruction;
  if (p.nearEnd) return "Near the end of the route. Check your surroundings and the entrance.";
  const ahead = p.toNext < 12 ? "Coming up" : "In about " + sayDistance(p.toNext);
  const start = p.along < 10 && p.next === 1 ? walk.steps[0].instruction + ". " : "";
  if (p.next === walk.steps.length - 1) return start + ahead + ", the route ends.";
  return start + ahead + ", " + turn.charAt(0).toLowerCase() + turn.slice(1) + ".";
}
