import React, { useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Platform, ScrollView, StyleSheet, Text, Vibration, View } from "react-native";
import { Pressable } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useIsFocused } from "@react-navigation/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, font, type } from "../theme";
import { IconChip } from "../components/ui";
import { getState, logEvent, subscribe } from "../lib/store";
import { markTaken, snooze } from "../lib/alarms";
import { speak, stop } from "../lib/speech";

const pad = (n: number) => String(n).padStart(2, "0");

export default function AlarmScreen() {
  const { medId } = useLocalSearchParams<{ medId?: string }>();
  const { medicines } = useSyncExternalStore(subscribe, getState);
  const med = medicines.find(m => m.id === medId);
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === "active");
  const [opened] = useState(() => new Date().toDateString());
  const [status, setStatus] = useState<"alert" | "saving" | "snoozed" | "error">("alert");
  const expired = opened !== new Date().toDateString();
  const available = !!med && !med.takenToday && !expired && status !== "snoozed";

  useEffect(() => {
    const sub = AppState.addEventListener("change", state => setActive(state === "active"));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!active || !focused || !med || !available || status !== "alert") return;
    logEvent("alarm_shown", med.id);
    if (Platform.OS !== "web") Vibration.vibrate([0, 400, 200, 400]);
    speak("Medicine reminder. " + med.name);
    return () => {
      if (Platform.OS !== "web") Vibration.cancel();
      stop();
    };
  }, [active, focused, med, available, status]);

  async function remindLater() {
    if (!med || !available || status === "saving") return;
    setStatus("saving");
    setStatus(await snooze(med.id) ? "snoozed" : "error");
  }

  function dismiss() {
    if (router.canGoBack()) router.back();
    else router.replace("/meds");
  }

  const message = !med || expired ? "This reminder is no longer available."
    : med.takenToday ? "Marked as taken today."
    : status === "snoozed" ? "Reminder set for 10 minutes from now."
    : status === "error" ? "Couldn’t snooze. Check your notification settings and try again."
    : "Scheduled for " + pad(med.hour) + ":" + pad(med.minute);

  return (
    <SafeAreaView style={styles.screen}>
      {focused && <StatusBar style="light" />}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.details}>
          <IconChip size={96} bg={colors.amberSoft}>
            <Ionicons name="notifications-outline" color={colors.amberDeep} size={46} />
          </IconChip>
          <Text style={styles.label}>Medicine reminder</Text>
          {med && <Text accessibilityRole="header" style={styles.title}>{med.name}</Text>}
          <Text accessibilityRole={status === "error" ? "alert" : "text"}
            accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>
        </View>
        {available && med && (
          <>
            <Pressable accessibilityRole="button" disabled={status === "saving"} onPress={() => markTaken(med.id)}
              style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}>
              <Text style={[styles.action, { color: colors.ink }]}>I took it</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={status === "saving"} onPress={remindLater}
              style={({ pressed }) => [styles.button, styles.outline, pressed && styles.pressed]}>
              <Text style={styles.action}>{status === "saving" ? "Scheduling…" : "Remind me in 10 minutes"}</Text>
            </Pressable>
          </>
        )}
        <Pressable accessibilityRole="button" onPress={dismiss}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Text style={styles.action}>{available ? "Dismiss" : "Close"}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.lockBg },
  content: { flexGrow: 1, padding: 22, gap: 12 },
  details: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingVertical: 24, gap: 12 },
  label: { fontFamily: font.bodyBold, fontSize: 18, color: colors.amberSoft, textAlign: "center", marginTop: 16 },
  title: { fontFamily: font.heading, fontSize: 34, color: colors.white, textAlign: "center" },
  message: { fontFamily: font.body, fontSize: 20, color: colors.white, textAlign: "center" },
  button: { minHeight: 56, borderRadius: 28, padding: 14, justifyContent: "center" },
  primary: { backgroundColor: colors.amberSoft },
  outline: { borderWidth: 2, borderColor: "#B9C1E8" },
  pressed: { opacity: 0.7 },
  action: { ...type.button, textAlign: "center" },
});
