import type { DepthReading } from "./depthReading";

// The native measurement screen uses DepthCamera. Only web bundles select
// xrDepth.web.ts, and only a compatible AR session may supply web readings.
export async function webDepthSupported() { return false; }
export function beginWebDepth(onReading: (r: DepthReading) => void, onEnded: () => void): () => void {
  let stopped = false;
  void Promise.resolve().then(() => {
    if (stopped) return;
    onReading({ status: "unavailable", timestampMs: Date.now() });
    onEnded();
  });
  return () => { stopped = true; };
}
