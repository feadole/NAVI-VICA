import React, { useCallback, useRef, useState, useSyncExternalStore } from "react";
import {
  AppState, Keyboard, Linking, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from "react-native";
import { Pressable } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, font, radius, space, type } from "../theme";
import { Card, IconChip, ScreenHeader, SectionLabel } from "../components/ui";
import { Medicine, getState, setState, subscribe, uid, logEvent, refreshMedicines, captureProfile } from "../lib/store";
import { scheduleMedicine, cancelMedicine, markTaken, checkReminders, ReminderStatus } from "../lib/alarms";
import { speak } from "../lib/speech";
import { registerMedicine } from "../lib/medicineVoice";

const pad = (n: number) => String(n).padStart(2, "0");
const time = (med: Medicine) => pad(med.hour) + ":" + pad(med.minute);

function Action({ label, onPress, disabled, hint, color = colors.terra }: {
  label: string; onPress: () => void; disabled?: boolean; hint?: string; color?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hint || label} disabled={disabled}
      style={({ pressed }) => [styles.action, { backgroundColor: color, opacity: disabled || pressed ? .65 : 1 }]}
      onPress={onPress}>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

export default function MedsScreen() {
  const { medicines } = useSyncExternalStore(subscribe, getState);
  const { fontScale } = useWindowDimensions();
  const clockSize = { width: Math.max(54, 40 * fontScale) };
  const [name, setName] = useState("");
  const [hour, setHour] = useState("08");
  const [minute, setMinute] = useState("00");
  const [status, setStatus] = useState<ReminderStatus>();
  const [busy, setBusy] = useState(false);
  const [dictated, setDictated] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const scroll = useRef<ScrollView>(null);
  const version = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++version.current;
    const result = await checkReminders();
    if (version.current === current) setStatus(result);
    return result;
  }, []);

  useFocusEffect(useCallback(() => {
    function resume() {
      refreshMedicines();
      setMessage("");
      void refresh();
    }
    resume();
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") resume();
    });
    return () => listener.remove();
  }, [refresh]));

  const meds = [...medicines].sort((a, b) => a.hour * 60 + a.minute - b.hour * 60 - b.minute);
  const taken = meds.filter(m => m.takenToday).length;
  const listOnly = status?.access === "unsupported" || status?.access === "denied";
  const canRetry = status && !listOnly;

  function report(text: string) {
    setMessage(text);
    scroll.current?.scrollTo({ y: 0 });
    speak(text);
  }

  async function save(med: Medicine, isNew: boolean) {
    if (busy) return;
    Keyboard.dismiss();
    setBusy(true);
    const current = captureProfile();
    const id = listOnly ? null : await scheduleMedicine(med);
    if (!current()) return;
    const saved = { ...med, notificationId: id || med.notificationId };
    setState(s => ({
      medicines: isNew ? [...s.medicines, saved]
        : s.medicines.map(m => m.id === med.id ? { ...m, notificationId: saved.notificationId } : m),
    }));
    if (isNew) {
      logEvent("med_added", med.name);
      setName("");
      setDictated(false);
    }
    const result = await refresh();
    if (!current()) return;
    setBusy(false);
    const prefix = isNew ? med.name + " saved. " : "";
    if (id && result.scheduled.has(id)) report(prefix + "Daily alert set for " + time(med) + ".");
    else if (id || result.access === "unknown") report(prefix + "Couldn’t verify the alert. Check your notification settings.");
    else report(prefix + (listOnly ? "No alert set." : "Couldn’t set the alert. Check notification permissions."));
  }

  function validationError(text: string) {
    setError(text);
    if (dictated) speak(text);
  }

  function addMedicine() {
    const trimmed = name.trim();
    if (!trimmed) return validationError("Enter a medicine name.");
    if (trimmed.length > 100) return validationError("Shorten the medicine name to 100 characters.");
    if (!/^\d{1,2}$/.test(hour) || +hour > 23 || !/^\d{1,2}$/.test(minute) || +minute > 59) {
      return validationError("Enter an hour from 00 to 23 and minutes from 00 to 59.");
    }
    if (meds.some(m => m.name.toLowerCase() === trimmed.toLowerCase() && m.hour === +hour && m.minute === +minute)) {
      return validationError("This medicine is already on your list at that time.");
    }
    setError("");
    void save({ id: uid(), name: trimmed, hour: +hour, minute: +minute, takenToday: false }, true);
  }

  function cancelDraft() {
    setName("");
    setHour("08");
    setMinute("00");
    setDictated(false);
    setError("");
    report("Reminder cancelled. Nothing was saved.");
  }

  const handler = useRef<Parameters<typeof registerMedicine>[0] | null>(null);
  handler.current = {
    prefill(draft) {
      if (busy) return report("Please wait for the last change to finish.");
      setName(draft.name);
      setHour(pad(draft.hour));
      setMinute(pad(draft.minute));
      setDictated(true);
      setError("");
      setMessage("");
      setRemoving(undefined);
      requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: false }));
    },
    command(action) {
      if (!dictated) return false;
      if (busy) report("Please wait for the last change to finish.");
      else if (action === "cancel") cancelDraft();
      else if (!status) validationError("Checking notifications. Try saving again in a moment.");
      else addMedicine();
      return true;
    },
  };
  useFocusEffect(useCallback(() => {
    const current = captureProfile();
    const unregister = registerMedicine({
      prefill: draft => { if (current()) handler.current?.prefill(draft); },
      command: action => current() && !!handler.current?.command(action),
    });
    return () => {
      unregister();
      setDictated(false);
    };
  }, []));

  async function remove(med: Medicine) {
    setBusy(true);
    const current = captureProfile();
    const cancelled = await cancelMedicine(med);
    if (!current()) return;
    setBusy(false);
    setRemoving(undefined);
    if (!cancelled) {
      report("Couldn’t cancel the alert. The medicine is still on your list.");
      return;
    }
    setState(s => ({ medicines: s.medicines.filter(m => m.id !== med.id) }));
    logEvent("med_removed", med.name);
    report(med.name + " removed.");
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <ScreenHeader title="My medicines" onBack={() => router.canGoBack() ? router.back() : router.replace("/home")} />
      <ScrollView ref={scroll} contentContainerStyle={styles.content} automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled">
        <View style={styles.summary}>
          <IconChip bg={colors.card} size={52}>
            <Ionicons name="medkit" color={colors.amber} size={26} />
          </IconChip>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.title}>{meds.length ? taken + " of " + meds.length + " taken today" : "Your daily list"}</Text>
            {meds.length ? (
              <View style={styles.track}>
                <View style={[styles.progress, { width: `${100 * taken / meds.length}%` }]} />
              </View>
            ) : <Text style={type.body}>Add a medicine and the time you take it.</Text>}
          </View>
        </View>

        {message ? <Text accessibilityLiveRegion="polite" style={type.bodyBold}>{message}</Text> : null}
        {status?.access === "unsupported" && (
          <Text style={type.body}>This browser saves your list without alerts. Set a separate reminder on your device if you need one.</Text>
        )}
        {status?.access === "denied" && (
          <Card style={styles.panel}>
            <Text style={type.body}>Notifications are off. Allow notifications in phone settings, then check each alert here.</Text>
            <Action label="Open settings" onPress={() => Linking.openSettings().catch(() => report("Open your phone settings to allow notifications."))} />
          </Card>
        )}

        {meds.map(med => {
          const scheduled = !!med.notificationId && status?.scheduled.has(med.notificationId);
          const alert = !status ? "Checking alert…" : scheduled ? "Daily alert set"
            : med.notificationId && status.access === "unknown" ? "Alert unverified" : "No active alert";
          return (
            <Card key={med.id} style={styles.panel}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{med.name}</Text>
                  <Text style={[type.body, { color: scheduled ? colors.greenDeep : colors.amberDeep }]}>
                    {time(med)} · {alert}
                  </Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={"Remove " + med.name}
                  disabled={busy} onPress={() => setRemoving(med.id)} style={styles.iconButton}>
                  <Ionicons name="trash-outline" size={22} color={colors.rose} />
                </Pressable>
              </View>
              {removing === med.id ? (
                <>
                  <Text style={type.body}>Remove this medicine and its reminders?</Text>
                  <View style={styles.actions}>
                    <Action label="Cancel" disabled={busy} onPress={() => setRemoving(undefined)} />
                    <Action label="Remove" color={colors.rose} disabled={busy} onPress={() => remove(med)} />
                  </View>
                </>
              ) : (
                <View style={styles.actions}>
                  {med.takenToday && med.lastTaken ? (
                    <View style={styles.taken}>
                      <Ionicons name="checkmark-circle" size={22} color={colors.green} />
                      <Text style={styles.checked} accessibilityLiveRegion="polite">Taken at {pad(new Date(med.lastTaken).getHours())}:{pad(new Date(med.lastTaken).getMinutes())}</Text>
                    </View>
                  ) : (
                    <Action label="Mark taken" hint={"Mark " + med.name + " at " + time(med) + " taken"}
                      color={colors.green} disabled={busy} onPress={() => {
                        setMessage("");
                        if (markTaken(med.id)) speak(med.name + " marked as taken.");
                      }} />
                  )}
                  {canRetry && !scheduled && (
                    <Action label="Set alert" hint={"Set daily alert for " + med.name + " at " + time(med)}
                      disabled={busy} onPress={() => save(med, false)} />
                  )}
                </View>
              )}
            </Card>
          );
        })}

        <Card style={styles.panel}>
          <SectionLabel>{dictated ? "Review your reminder" : "Add a medicine"}</SectionLabel>
          {dictated && <Text accessibilityLiveRegion="polite" style={type.body}>
            Check the name and daily time, then save or cancel below. You can also say “save reminder” or “cancel reminder”.
          </Text>}
          <TextInput value={name} onChangeText={setName} placeholder="Medicine name"
            placeholderTextColor={colors.faint} accessibilityLabel="Medicine name"
            editable={!busy} maxLength={100} style={styles.field} />
          <View style={styles.times}>
            <Text style={[type.bodyBold, { flexShrink: 1 }]}>Daily time{"\n"}<Text style={type.sub}>24-hour clock</Text></Text>
            <View style={styles.row}>
              <TextInput accessibilityLabel="Hour, 0 to 23" keyboardType="number-pad" maxLength={2}
                value={hour} onChangeText={setHour} editable={!busy} selectTextOnFocus style={[styles.clock, clockSize]} />
              <Text style={styles.title}>:</Text>
              <TextInput accessibilityLabel="Minutes, 0 to 59" keyboardType="number-pad" maxLength={2}
                value={minute} onChangeText={setMinute} editable={!busy} selectTextOnFocus style={[styles.clock, clockSize]} />
            </View>
          </View>
          {error ? <Text accessibilityRole="alert" style={[type.body, { color: colors.rose }]}>{error}</Text> : null}
          <Action label={busy ? "Please wait…" : listOnly ? "Save medicine" : "Save with alert"}
            disabled={busy || !status} onPress={addMedicine} />
          {dictated && <Action label="Cancel reminder" color={colors.muted} disabled={busy} onPress={cancelDraft} />}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.screen, paddingTop: 10, paddingBottom: 28, gap: 14 },
  summary: { backgroundColor: colors.amberSoft, borderRadius: radius.card, flexDirection: "row", alignItems: "center", gap: 14, padding: 18 },
  track: { height: 7, borderRadius: 4, backgroundColor: colors.card, overflow: "hidden" },
  progress: { backgroundColor: colors.green, height: 7, borderRadius: 4 },
  title: { fontFamily: font.heading, fontSize: 21, color: colors.ink },
  panel: { padding: 16, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconButton: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  action: { flexGrow: 1, minHeight: 50, borderRadius: 25, padding: 12, justifyContent: "center" },
  actionText: { fontFamily: font.bodyBold, color: colors.white, fontSize: 17, textAlign: "center" },
  taken: { flexDirection: "row", gap: 6, alignItems: "center" },
  checked: { ...type.bodyBold, flexShrink: 1, color: colors.greenDeep },
  field: { ...type.body, minHeight: 54, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.fieldBorder },
  times: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  clock: { fontFamily: font.heading, fontSize: 23, color: colors.terraDeep, textAlign: "center", minHeight: 54, paddingVertical: 8, borderRadius: 14, backgroundColor: colors.terraFaintBg },
});
