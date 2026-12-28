import { AppState, Platform } from "react-native";
import { Accelerometer } from "expo-sensors";
import { cue } from "./haptics";
import { makeImpactCheck } from "./impact";
import { isSpeaking, speak } from "./speech";

type MotionType = typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> };
export async function allowMotion(): Promise<boolean> {
  try {
    if (Platform.OS !== "web")
      return await Accelerometer.isAvailableAsync() && (await Accelerometer.requestPermissionsAsync()).granted;
    const motion = globalThis.DeviceMotionEvent as MotionType | undefined;
    if (!motion) return false;
    return !motion.requestPermission || await motion.requestPermission() === "granted";
  } catch { return false; }
}

export function watchImpacts(onImpact?: (message:string)=>void) {
  let detach: (() => void) | undefined;
  function refresh() {
    detach?.();
    detach = undefined;
    if (AppState.currentState !== "active") return;
    const check = makeImpactCheck();
    function sample(x: number, y: number, z: number) {
      if (!detach || !check(x, y, z, Date.now())) return;
      cue("impact");
      const message="Strong jolt detected. Pause and check your surroundings.";
      onImpact?.(message);
      if (!isSpeaking()) speak(message, {force:true,private:true});
    }
    if (Platform.OS === "web") {
      // DeviceMotion uses m/s². Expo's browser accelerometer emulates axes
      // from orientation angles, which cannot measure an impact.
      const handler = ({ accelerationIncludingGravity: a }: DeviceMotionEvent) => {
        if (a && a.x != null && a.y != null && a.z != null) sample(a.x/9.81, a.y/9.81, a.z/9.81);
      };
      window.addEventListener("devicemotion", handler);
      detach = () => window.removeEventListener("devicemotion", handler);
    } else {
      Accelerometer.setUpdateInterval(55);
      const sub = Accelerometer.addListener(({x,y,z}) => sample(x,y,z));
      detach = () => sub.remove();
    }
  }
  refresh();
  const sub = AppState.addEventListener("change", refresh);
  return () => { sub.remove(); detach?.(); detach = undefined; };
}
