/* Optional foreground motion check. A jolt can prompt a check-in. */
import { Accelerometer } from "expo-sensors";
import { captureProfile, logEvent } from "./store";

let sub: { remove(): void } | null = null;
let onFall: (() => void) | null = null;

export function startFallDetection(handler: () => void) {
  onFall = handler;
  if (sub) return;
  // Baseline, cooldown and any events still in the OS queue belong to this
  // listener and its owner, never to the next signed-in user.
  const current = captureProfile();
  let active = true;
  let lastMag = 9.8;
  let cooldownUntil = 0;
  Accelerometer.setUpdateInterval(120);
  const subscription = Accelerometer.addListener(({ x, y, z }) => {
    if (!active || !current()) return;
    const mag = Math.sqrt(x * x + y * y + z * z) * 9.81;
    const jerk = Math.abs(mag - lastMag);
    lastMag = mag;
    if (jerk > 25 && Date.now() > cooldownUntil) {
      cooldownUntil = Date.now() + 30_000;
      logEvent("fall_suspected");
      onFall?.();
    }
  });
  sub = { remove() { active = false; subscription.remove(); } };
}

export function stopFallDetection() {
  sub?.remove(); sub = null; onFall = null;
}
