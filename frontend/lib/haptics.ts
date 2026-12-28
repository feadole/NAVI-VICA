import { Platform, Vibration } from "react-native";
import * as Haptics from "expo-haptics";
import { getState } from "./store";

type Cue = "tap" | "turn" | "warning" | "arrival" | "impact";
const patterns: Record<Cue, number[]> = {
  tap: [14], turn: [75, 65, 75], warning: [180, 90, 180], arrival: [80, 60, 180], impact: [250, 90, 250],
};

export function canVibrate() {
  return Platform.OS !== "web" || typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

// Never depend on vibration alone. OS settings, browser restrictions and
// hardware can all suppress it even after accepting the request.
export function cue(kind: Cue, test = false): boolean {
  if (!test && getState().profile.hapticFeedback === false) return false;
  try {
    if (Platform.OS === "web") return !!navigator.vibrate?.(patterns[kind]);
    if (Platform.OS === "android" && kind !== "tap") {
      Vibration.vibrate([0, ...patterns[kind]]);
    } else {
      const result = kind === "tap" ? Haptics.selectionAsync() :
        kind === "turn" ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) :
        Haptics.notificationAsync(kind === "arrival" ? Haptics.NotificationFeedbackType.Success :
          kind === "impact" ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Warning);
      void result.catch(() => { if (kind !== "tap") Vibration.vibrate(200); });
    }
    return true;
  } catch { return false; }
}
