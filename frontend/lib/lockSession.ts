import { requireOptionalNativeModule } from "expo";
import { AppState, PermissionsAndroid, Platform } from "react-native";

type SessionModule = {
  start(token: number): Promise<boolean>;
  stop(): void;
  isActive(token: number): boolean;
  addListener(event: "onLockStop", fn: (event: { token: number }) => void): { remove(): void };
};

const bridge = Platform.OS === "android" && Number(Platform.Version) >= 33
  ? requireOptionalNativeModule<SessionModule>("VicaSession") : null;
const listeners = new Set<() => void>();
let generation = 0;
let active = false;
let pending: Promise<boolean> | undefined;
let subscription: { remove(): void } | undefined;

export function onLockStop(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function invalidate() {
  generation++;
  active = false;
  pending = undefined;
  subscription?.remove();
  subscription = undefined;
}

export function stopLockSession(): void {
  invalidate();
  try { bridge?.stop(); } catch { /* Native context already destroyed. */ }
}

export function lockSessionActive() {
  if (!active) return false;
  if (Platform.OS === "ios") return true;
  try { return bridge?.isActive(generation) === true; } catch { return false; }
}

async function enable(token: number): Promise<boolean> {
  if (Platform.OS === "ios") {
    // iOS uses the caller’s active playAndRecord audio session.
    active = true;
    return true;
  }
  if (!bridge || AppState.currentState !== "active") return false;
  if (!await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)) return false;
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (generation !== token) return false;
  if (!await PermissionsAndroid.check(permission)) {
    if (generation !== token || AppState.currentState !== "active") return false;
    if (await PermissionsAndroid.request(permission) !== PermissionsAndroid.RESULTS.GRANTED) return false;
  }
  if (generation !== token || AppState.currentState !== "active") return false;
  subscription = bridge.addListener("onLockStop", event => {
    if (event.token !== generation || token !== generation) return;
    invalidate();
    listeners.forEach(fn => fn());
  });
  const started = await bridge.start(token);
  if (generation !== token) return false;
  active = started && bridge.isActive(token);
  if (!active) stopLockSession();
  return active;
}

// Called only for an explicit user request while the app is in the foreground.
export async function startLockSession(): Promise<boolean> {
  if (lockSessionActive()) return true;
  if (pending) return pending;
  if (active) stopLockSession();
  const token = ++generation;
  pending = enable(token).catch(() => {
    if (generation === token) stopLockSession();
    return false;
  }).finally(() => {
    if (generation === token) pending = undefined;
  });
  return pending;
}
