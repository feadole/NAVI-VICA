import { useCallback, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { useFocusEffect } from "expo-router";
import * as Location from "expo-location";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { speak, stop } from "./speech";
import { signalDisplay } from "./displaySignals";
import { cue as vibrate } from "./haptics";
import { cue, makeTracker, registerGuidance, type Progress } from "./guidance";
import type { Walk } from "./walking";

// Starting guidance explicitly requests spoken cues even when chat is muted.
// Live position and guidance information stays out of the conversation history.
const announce = (message: string) => speak(message, {force:true, private:true});

export function useGuidanceCommands(handler: (text: string) => boolean) {
  const latest = useRef(handler);
  latest.current = handler;
  useFocusEffect(useCallback(() => registerGuidance(text => latest.current(text)), []));
}

type Sample = Pick<Location.LocationObject, "coords" | "timestamp">;
const browserOptions = { maximumAge: 0, enableHighAccuracy: true, timeout: 15000 };

// Expo SDK 54's web adapter can return an infinitely old cached position, and
// on web its Expo watch ID may differ from the browser ID required to stop it.
export async function currentPosition(signal: AbortSignal): Promise<Sample> {
  if (Platform.OS === "web") {
    if (!navigator.geolocation) throw new Error("Location is unavailable. Enter a starting point instead.");
    return new Promise((resolve, reject) => {
      const cancel = () => reject(new Error("Location request cancelled."));
      if (signal.aborted) return cancel();
      signal.addEventListener("abort", cancel, { once: true });
      const done = () => signal.removeEventListener("abort", cancel);
      navigator.geolocation.getCurrentPosition(fix => {
        done();
        const { latitude, longitude } = fix.coords;
        if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) ||
            !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          reject(new Error("Location is unavailable. Enter a starting point instead."));
          return;
        }
        resolve(fix);
      }, error => {
        done();
        const reason = error?.code === 1 ? "Location access is off." : error?.code === 3 ? "GPS timed out." : "Location is unavailable.";
        reject(new Error(reason + " Enter a starting point or check permissions."));
      }, browserOptions);
    });
  }
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted || signal.aborted) throw new Error("Location is off. Enter a starting point instead.");
  return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
}

let wakeId = 0;
const warning = {
  poor: "GPS is too imprecise for a turn. Check your location.",
  off: "You seem off the route. Check your position or choose Replan.",
  uncertain: "I can’t tell which part of the route you’re on. Check your location or choose Replan.",
};
type Session = { active: boolean; message: string; progress?: Progress; finished?: boolean };

export function useWalkingGuide() {
  const [session, setSession] = useState<Session>();
  const release = useRef<(() => void) | undefined>(undefined);

  const clear = useCallback(() => {
    release.current?.();
    release.current = undefined;
  }, []);

  const pause = useCallback((announce = true) => {
    if (!release.current) return;
    clear();
    signalDisplay("pause");
    setSession({ active: false, message: "Guidance paused. Location tracking is off." });
    if (announce) speak("Guidance paused. Location tracking is off.", { force:true, private:true });
    else stop();
  }, [clear]);

  const end = useCallback((announce = true) => {
    clear();
    setSession(undefined);
    if (announce) speak("Guidance stopped. Back to the route preview.", { force:true, private:true });
  }, [clear]);

  useFocusEffect(useCallback(() => {
    const sub = AppState.addEventListener("change", state => {
      if (state === "background") pause(false);
    });
    return () => { sub.remove(); pause(false); };
  }, [pause]));

  function start(walk: Walk, destination?: string, endGap?: string) {
    if (release.current) return;
    const match = makeTracker(walk);
    let watching: Location.LocationSubscription | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let lastCue = "";
    let lastSpokenAt = 0;
    let lastSpokenDistance = 0;
    let lastTime = 0;
    // Use a separate tag per session so a late activation cannot release the
    // next session's lock. Some browsers and power-saving modes deny this.
    const tag = "vica-walk-" + ++wakeId;
    const awake = activateKeepAwakeAsync(tag).then(() => true, () => false);
    function cleanup() {
      clearTimeout(timer);
      watching?.remove();
      void awake.then(held => held ? deactivateKeepAwake(tag) : undefined).catch(() => {});
    }
    release.current = cleanup;
    const current = () => release.current === cleanup;
    function finish(message: string, arrived = false) {
      if (!current()) return;
      clear();
      setSession({ active: false, message, finished: arrived });
      signalDisplay(arrived?"arrive":"pause");
      vibrate(arrived ? "arrival" : "warning");
      announce(message);
    }
    function publish(message: string, key: string, progress?: Progress) {
      setSession({ active: true, message, progress });
      // Never suppress a new turn or warning because it followed another cue
      // quickly. On longer stretches confirm progress every hundred meters.
      const reminder = progress && progress.along - lastSpokenDistance >= 100 &&
        Date.now() - lastSpokenAt >= 30000;
      if (lastCue === key && !reminder) return;
      lastSpokenAt = Date.now();
      if (progress) lastSpokenDistance = progress.along;
      if (key !== lastCue) vibrate(progress ? "turn" : "warning");
      signalDisplay("attention");
      lastCue = key;
      announce(message);
    }
    function watchdog(fixTime?: number) {
      clearTimeout(timer);
      timer = setTimeout(() => finish("I can’t confirm your position on this route. Guidance paused. Check your position before resuming."),
        fixTime ? Math.max(0, fixTime + 12000 - Date.now()) : 20000);
    }
    function update({ coords, timestamp }: Sample) {
      if (!current() || timestamp <= lastTime) return;
      if (timestamp <= Date.now() + 2000) lastTime = timestamp;
      const result = match({ lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy, timestamp }, Date.now());
      if (result.status !== "matched") {
        publish(warning[result.status], result.status);
        return;
      }
      watchdog(timestamp);
      const p = result.progress;
      const message = cue(walk, p);
      if (p.nearEnd) {
        const arrival = destination ? "Near the end of the route to " + destination + ". Check your surroundings and the entrance." : message;
        finish(arrival + (endGap ? " " + endGap : "") + " Guidance stopped.", true);
        return;
      }
      // Speak each approach once, even when GPS fluctuates near the threshold.
      const band = p.toNext < 12 ? 0 : p.toNext <= 35 ? 1 : 2;
      const key = p.next + ":" + band;
      if (lastCue.startsWith(p.next + ":") && band > Number(lastCue.split(":")[1])) {
        setSession({ active: true, message, progress: p });
      } else {
        publish(message, key, p);
      }
    }
    const failed = () => finish("Location is unavailable. Check GPS and permissions, then resume.");
    async function subscribe() {
      if (Platform.OS === "web") {
        const id = navigator.geolocation.watchPosition(update, failed, browserOptions);
        watching = { remove: () => navigator.geolocation.clearWatch(id) };
      } else {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!current()) return;
        if (!permission.granted) return failed();
        watching = await Location.watchPositionAsync({
          accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 1,
        }, update, failed);
      }
      if (!current()) watching.remove();
    }
    const message = "Finding your position. Keep this screen open for directions.";
    setSession({ active: true, message });
    announce(message);
    watchdog();
    void subscribe().catch(failed);
  }
  return { session, start, pause, end };
}
