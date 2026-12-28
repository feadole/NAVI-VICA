export type DepthReading =
  | { status: "measured"; meters: number; timestampMs: number }
  | { status: "tracking" | "uncertain" | "denied" | "unavailable" | "interrupted"; timestampMs: number };

export type DepthEvent = { status: string; timestampMs: number; samples?: number[] };

// The bridge is private to DepthCamera. Reject guessed distances, dropped
// frames and low-confidence or mixed-depth regions before emitting a number.
export function readCenterDepth(event: DepthEvent, nowMs: number): DepthReading {
  const unknown: DepthReading = { status: "uncertain", timestampMs: nowMs };
  const { status, timestampMs, samples } = event;
  if (status === "denied" || status === "unavailable" || status === "interrupted" || status === "tracking") {
    return { status, timestampMs: nowMs };
  }
  if (status !== "samples" || !Array.isArray(samples) || samples.length !== 25 ||
      !Number.isFinite(timestampMs) || timestampMs > nowMs || nowMs - timestampMs > 450) return unknown;
  const valid: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i];
    // Zero is a low-confidence mask. Missing points are allowed on the edge
    // of the 5 × 5 patch only. The inner 3 × 3 must all be high confidence.
    if (value === 0 && (i < 5 || i >= 20 || i % 5 === 0 || i % 5 === 4)) continue;
    if (!Number.isFinite(value) || value < 0.25 || value > 5) return unknown;
    valid.push(value);
  }
  if (valid.length < 21) return unknown;
  valid.sort((a,b) => a - b);
  const mid = Math.floor(valid.length / 2);
  const meters = valid.length % 2 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
  if (valid[valid.length - 1] - valid[0] > Math.max(0.08, meters * 0.04)) return unknown;
  return { status: "measured", meters, timestampMs };
}
