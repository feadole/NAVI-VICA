import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { Medicine, getState, setState, logEvent, refreshMedicines, captureProfile } from "./store";

const CHANNEL = "medicine";
const snoozeId = (id: string) => "snooze-" + id;
const native = Platform.OS === "android" || Platform.OS === "ios";
type Access = "granted" | "ask" | "denied" | "unsupported" | "unknown";
export type ReminderStatus = { access: Access; scheduled: Set<string> };

function pending(id: unknown) {
  refreshMedicines();
  return getState().medicines.find(m => m.id === id && !m.takenToday);
}

export async function initAlarms() {
  if (!native) return;
  Notifications.setNotificationHandler({
    handleNotification: async notification => {
      const id = notification.request.content.data?.medId;
      const show = !id || !!pending(id);
      return {
        shouldPlaySound: show, shouldSetBadge: false,
        shouldShowBanner: show, shouldShowList: show,
      };
    },
  });
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: "Medicine reminders",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
      vibrationPattern: [0, 400, 200, 400],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
}

async function access(request = false): Promise<Access> {
  if (!native) return "unsupported";
  try {
    const permission = request
      ? await Notifications.requestPermissionsAsync()
      : await Notifications.getPermissionsAsync();
    if (!permission.granted) return permission.canAskAgain && !request ? "ask" : "denied";
    if (permission.ios?.allowsAlert === false) return "denied";
    if (Platform.OS === "android" && Number(Platform.Version) >= 26) {
      const channel = await Notifications.getNotificationChannelAsync(CHANNEL);
      if (!channel) return "unknown";
      if (channel.importance === Notifications.AndroidImportance.NONE) return "denied";
    }
    return "granted";
  } catch {
    return "unknown";
  }
}

export async function requestAlarmPermission() {
  return await access(true) === "granted";
}

// A saved notification ID alone doesn't guarantee the OS still has the reminder.
export async function checkReminders(): Promise<ReminderStatus> {
  const state = await access();
  if (state !== "granted") return { access: state, scheduled: new Set() };
  try {
    const requests = await Notifications.getAllScheduledNotificationsAsync();
    return { access: state, scheduled: new Set(requests.map(r => r.identifier)) };
  } catch {
    return { access: "unknown", scheduled: new Set() };
  }
}

// Keep medicine names off the lock screen. Recording a dose or snoozing
// requires opening the app and reviewing the medicine first.
function content(medId: string) {
  return {
    title: "Medicine reminder", body: "Open NAVI-VICA to review your medicine.",
    sound: "default", data: { medId },
  };
}

export async function scheduleMedicine(med: Medicine): Promise<string | null> {
  const current = captureProfile();
  if (!await requestAlarmPermission() || !current()) return null;
  try {
    const id = await Notifications.scheduleNotificationAsync({
      identifier: med.notificationId || "daily-" + med.id,
      content: content(med.id),
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        channelId: CHANNEL, hour: med.hour, minute: med.minute,
      },
    });
    if (!current()) {
      if (!med.notificationId) await Notifications.cancelScheduledNotificationAsync(id);
      return null;
    }
    return id;
  } catch {
    return null;
  }
}

export async function cancelMedicine(med: Medicine) {
  if (!native || !med.notificationId) return true;
  try {
    await Notifications.cancelScheduledNotificationAsync(snoozeId(med.id));
    await Notifications.cancelScheduledNotificationAsync(med.notificationId);
    return true;
  } catch {
    return false;
  }
}

export async function snooze(medId: string) {
  const current = captureProfile();
  if (await access() !== "granted" || !current() || !pending(medId)) return false;
  try {
    const id = await Notifications.scheduleNotificationAsync({
      identifier: snoozeId(medId), content: content(medId),
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        channelId: CHANNEL, seconds: 600, repeats: false,
      },
    });
    if (!id) return false;
    if (!current()) {
      await Notifications.cancelScheduledNotificationAsync(id);
      return false;
    }
    logEvent("alarm_snoozed", medId);
    return true;
  } catch {
    return false;
  }
}

export function markTaken(medId: string) {
  if (!pending(medId)) return false;
  setState((s) => ({
    medicines: s.medicines.map((m) =>
      m.id === medId ? { ...m, takenToday: true, lastTaken: Date.now() } : m),
  }));
  logEvent("med_taken", medId);
  if (native) void Notifications.cancelScheduledNotificationAsync(snoozeId(medId)).catch(() => {});
  return true;
}

export function attachAlarmResponses(onOpenAlarm: (medId: string) => void) {
  const current = captureProfile();
  let attached = true;
  let last: string | undefined;
  function open({ notification: { request, date } }: Notifications.NotificationResponse) {
    // A native event may already be queued while account switching removes
    // this listener. Never open or consume it on behalf of a different user.
    if (!attached || !current()) return;
    const id = request.content.data?.medId;
    if (typeof id !== "string") return;
    Notifications.clearLastNotificationResponse();
    // iOS reports seconds since epoch, Android reports milliseconds.
    const delivered = new Date(date < 1e12 ? date * 1000 : date);
    const key = request.identifier + ":" + date;
    if (last === key || delivered.toDateString() !== new Date().toDateString() || !pending(id)) return;
    last = key;
    onOpenAlarm(id);
  }
  const sub = Notifications.addNotificationResponseReceivedListener(open);
  const initial = Notifications.getLastNotificationResponse();
  if (initial) open(initial);
  return () => { attached = false; sub.remove(); };
}
