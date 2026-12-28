import React, { useRef, useState, useSyncExternalStore } from "react";
import { Keyboard, Platform, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Card, PillButton, Row, ScreenHeader, SectionLabel } from "../components/ui";
import { Pressable } from "../components/Pressable";
import { colors, radius, space, type } from "../theme";
import { captureProfile, getState, setState, subscribe } from "../lib/store";
import { speak } from "../lib/speech";
import {
  addAppointment, addNote, addSymptom, byTime, careSummary, healthFields, healthLines,
  validAppointment, type CareData, type HealthCard,
} from "../lib/care";

const sections = [
  ["notes", "Personal notes", "document-text-outline"],
  ["appointments", "Appointments", "alarm-outline"],
  ["health", "Health card", "heart-outline"],
  ["symptoms", "Symptom log", "pulse"],
  ["summary", "Share a summary", "share-social-outline"],
] as const;
type Section = typeof sections[number][0];
type List = "notes" | "symptoms" | "appointments";
const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
const count = (n: number, noun: string) => n + " " + noun + (n === 1 ? "" : "s");

function Field({ label, value, onChange, hint, long, numeric }: {
  label: string; value: string; onChange: (value: string) => void; hint?: string; long?: boolean; numeric?: boolean;
}) {
  return (
    <View style={{ gap: 5 }}>
      <Text style={type.bodyBold}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} multiline={long}
        keyboardType={numeric ? "number-pad" : "default"} placeholder={hint} placeholderTextColor={colors.faint}
        style={[styles.field, long && styles.long]} />
    </View>
  );
}

function readAloud(text: string) {
  speak(text, { private: true, force: true, intentional: true });
}

function updateCare(update: (current: CareData) => CareData) {
  setState(s => ({ profile: { ...s.profile, care: update(s.profile.care || {}) } }));
}

function Records({ list, care, report }: { list: List; care: CareData; report: (text: string) => void }) {
  const [text, setText] = useState("");
  const [date, setDate] = useState(() => localDate(new Date()));
  const [time, setTime] = useState("");
  const [removing, setRemoving] = useState("");
  const isVisit = list === "appointments";
  const noun = isVisit ? "appointment" : list === "notes" ? "note" : "symptom";
  const entries = isVisit ? [...(care.appointments || [])].sort(byTime) : care[list] || [];

  function save() {
    if (!text.trim()) return report("Please enter your " + noun + " first.");
    if (isVisit) {
      const day = date.trim().replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
      const clock = time.trim().replace(/^(\d{1,2}):?(\d{2})$/, (_, h, m) => pad(+h) + ":" + m);
      if (!validAppointment(day, clock)) return report("Enter a valid local date and time, for example 2027-04-15 and 09:30.");
      updateCare(c => addAppointment(c, text, day, clock));
      setDate(day);
      setTime("");
    } else {
      updateCare(c => list === "notes" ? addNote(c, text) : addSymptom(c, text));
    }
    setText("");
    setRemoving("");
    report(isVisit ? "Appointment saved. No alert was set." : list === "notes" ? "Note saved." : "Symptom recorded.");
  }

  function remove(id: string) {
    updateCare(c => ({ ...c, [list]: c[list]?.filter(item => item.id !== id) }));
    setRemoving("");
    report("Removed the " + noun + ".");
  }

  return (
    <>
      <Card style={styles.panel}>
        <Field label={isVisit ? "Appointment name" : list === "notes" ? "New note" : "How are you feeling?"}
          value={text} onChange={setText} long={!isVisit} />
        {isVisit && <>
          <Field label="Date (YYYY-MM-DD)" value={date} onChange={setDate} numeric />
          <Field label="Local time (24-hour clock)" hint="09:30" value={time} onChange={setTime} numeric />
          <Text style={type.sub}>You can also enter 0930 for 9:30 am. Appointments are saved without alerts.</Text>
        </>}
        <PillButton label={list === "symptoms" ? "Log symptom" : "Save " + noun} onPress={save} height={52} />
      </Card>
      {entries.length ? <SectionLabel>{count(entries.length, noun)}</SectionLabel> : (
        <Text style={type.body}>No {noun}s saved yet.</Text>
      )}
      {entries.map((item, index) => {
        const label = noun + " " + (index + 1);
        const title = "title" in item ? item.title : item.text;
        const stamp = "date" in item ? item.date + " at " + item.time : new Date(item.createdAt).toLocaleString();
        return (
          <Card key={item.id} style={styles.panel}>
            <Text style={type.sub}>{stamp}</Text>
            <Text selectable style={type.body}>{title}</Text>
            {removing === item.id ? (
              <>
                <Text accessibilityLiveRegion="polite" style={type.bodyBold}>Remove this {noun} permanently?</Text>
                <View style={styles.actions}>
                  <PillButton kind="soft" label="Cancel" height={48} onPress={() => setRemoving("")} />
                  <PillButton kind="red" label="Remove" height={48} onPress={() => remove(item.id)} />
                </View>
              </>
            ) : (
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" accessibilityLabel={"Read " + label + " aloud"} style={styles.action}
                  onPress={() => readAloud(stamp + ". " + title)}>
                  <Ionicons name="volume-high-outline" size={22} color={colors.terraDeep} />
                  <Text style={[type.bodyBold, { color: colors.terraDeep }]}>Read aloud</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={"Remove " + label} style={styles.action}
                  onPress={() => setRemoving(item.id)}>
                  <Ionicons name="trash-outline" size={21} color={colors.red} />
                  <Text style={[type.bodyBold, { color: colors.red }]}>Remove</Text>
                </Pressable>
              </View>
            )}
          </Card>
        );
      })}
    </>
  );
}

function HealthEditor({ saved, report }: { saved?: HealthCard; report: (text: string) => void }) {
  const [draft, setDraft] = useState(saved || {});
  const lines = healthLines(draft);
  return (
    <Card style={styles.panel}>
      <Text style={type.body}>Leave anything you’re unsure of blank. Changes here won’t update medicine reminders.</Text>
      {healthFields.map(([key, label]) => (
        <Field key={key} label={label} value={draft[key] || ""} long={key !== "bloodGroup"}
          onChange={value => setDraft(previous => ({ ...previous, [key]: value }))} />
      ))}
      <PillButton label="Save health card" onPress={() => {
        updateCare(c => ({ ...c, health: draft }));
        report("Health card saved.");
      }} />
      {!!lines.length && <PillButton label="Read card aloud" kind="soft" onPress={() => readAloud(lines.join(". "))} />}
    </Card>
  );
}

function Summary({ care, report }: { care: CareData; report: (text: string) => void }) {
  const summary = careSummary(care);
  if (!summary) return <Text style={type.body}>Add a health card, symptom or appointment to create a summary.</Text>;
  async function share() {
    const current = captureProfile();
    try {
      if (Platform.OS === "web") {
        await navigator.share({ title: "Care summary", text: summary });
      } else {
        await Share.share({ title: "Care summary", message: summary });
      }
    } catch (error) {
      if (current() && (error as Error)?.name !== "AbortError") report("Couldn’t open sharing. You can select and copy the summary.");
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([summary], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.download = "care-summary.txt";
    anchor.href = url;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return (
    <>
      <Text style={type.body}>Review the exact text below. It excludes personal notes. Share only with someone you trust.</Text>
      <Card style={styles.panel}>
        <Text selectable style={type.body}>{summary}</Text>
        <PillButton label="Read summary aloud" kind="soft" onPress={() => readAloud(summary)} />
      </Card>
      {(Platform.OS !== "web" || typeof navigator.share === "function") &&
        <PillButton label="Choose where to share" onPress={share} />}
      {Platform.OS === "web" && <PillButton label="Download text file" kind="outline" onPress={download} />}
    </>
  );
}

export default function Care() {
  const { profile } = useSyncExternalStore(subscribe, getState);
  const care = profile.care || {};
  const { section } = useLocalSearchParams<{ section?: string }>();
  const current = sections.find(([key]) => key === section);
  const page = current?.[0];
  const scroll = useRef<ScrollView>(null);
  const [feedback, setFeedback] = useState<{ page: Section | undefined; text: string }>();
  const captions: Record<Section, string> = {
    notes: count(care.notes?.length || 0, "saved note"),
    appointments: count(care.appointments?.length || 0, "saved appointment"),
    health: "Blood group, allergies, conditions and medicines",
    symptoms: "Record how you feel over time",
    summary: "Review your health information before sharing",
  };

  function report(text: string) {
    Keyboard.dismiss();
    setFeedback({ page, text });
    scroll.current?.scrollTo({ y: 0 });
    speak(text, { private: true });
  }
  function open(section: string) {
    setFeedback(undefined);
    router.setParams({ section });
  }
  function back() {
    if (page) open("overview");
    else if (router.canGoBack()) router.back();
    else router.replace("/tools");
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <ScreenHeader title={current?.[1] || "Care organizer"} onBack={back} />
      <ScrollView key={page || "overview"} ref={scroll} contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        {feedback && feedback.page === page &&
          <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback.text}</Text>}
        {!page ? (
          <>
            <Text style={type.body}>Keep your records together in this profile. Try saying “Take a note” or “Open my appointments”.</Text>
            {sections.map(([key, title, icon]) => (
              <Row key={key} title={title} subtitle={captions[key]} onPress={() => open(key)}
                icon={<Ionicons name={icon} size={23} color={colors.terraDeep} />}
                right={<Ionicons name="chevron-forward" size={19} color={colors.muted} />} />
            ))}
          </>
        ) : page === "health" ? (
          <HealthEditor saved={care.health} report={report} />
        ) : page === "summary" ? (
          <Summary care={care} report={report} />
        ) : (
          <Records key={page} list={page} care={care} report={report} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.screen, paddingTop: 10, paddingBottom: 28, gap: 14 },
  panel: { padding: 16, gap: 12 },
  feedback: { ...type.bodyBold, backgroundColor: colors.terraFaintBg, padding: 12, borderRadius: radius.chip },
  field: { ...type.body, paddingHorizontal: 12, paddingVertical: 11, minHeight: 50, color: colors.ink,
    backgroundColor: colors.card, borderRadius: radius.chip, borderWidth: 1.5, borderColor: colors.fieldBorder },
  long: { minHeight: 90, textAlignVertical: "top" },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  action: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 48 },
});
