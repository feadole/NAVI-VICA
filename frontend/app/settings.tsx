import React, { useState, useSyncExternalStore } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Accelerometer } from "expo-sensors";
import { colors, font, space, type } from "../theme";
import { Card, Row, SectionLabel, ScreenHeader, PillButton } from "../components/ui";
import { getState, setState, subscribe, type Profile } from "../lib/store";
import { speak } from "../lib/speech";

function Choices<T extends string | number>({ items, value, select, title }: {
  items: [string, T][]; value: T; select: (v: T) => void; title: string;
}) {
  return (
    <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
      {items.map(([label, choice]) => (
        <Pressable key={label} accessibilityRole="button" accessibilityLabel={title + " " + label}
          accessibilityState={{ selected: choice === value }} onPress={() => select(choice)}
          style={({ pressed }) => [styles.choice, choice === value && styles.checked, pressed && { opacity: .7 }]}>
          <Text style={{ fontFamily: font.bodyBold, color: choice === value ? colors.terraDeep : colors.ink,
            fontSize: 16, textAlign: "center" }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function SettingsScreen() {
  const { profile, contacts } = useSyncExternalStore(subscribe, getState);
  const [removeId, setRemoveId] = useState("");
  const [error, setError] = useState("");
  const change = (patch: Partial<Profile>) => setState(s => ({ profile: { ...s.profile, ...patch } }));
  const next = <Ionicons name="chevron-forward" color={colors.muted} size={19} />;

  async function motion(enabled: boolean) {
    setError("");
    if (enabled) {
      try {
        if (!await Accelerometer.isAvailableAsync() || !(await Accelerometer.requestPermissionsAsync()).granted) {
          setError("Motion access is unavailable. Check your device permissions.");
          return;
        }
      } catch {
        setError("This device could not start motion checks.");
        return;
      }
    }
    change({ fallDetectionEnabled: enabled });
  }

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <ScreenHeader title="Settings" onBack={() => router.canGoBack() ? router.back() : router.replace("/home")} />
      <ScrollView contentContainerStyle={styles.body}>
        <Row title={profile.name || "Personalize Home"} subtitle="Edit name and favorite tool"
          onPress={() => router.push("/setup")} right={next}
          icon={<Ionicons name="person" size={22} color={colors.terra} />} />
        <Card style={styles.section}>
          <SectionLabel>Home text size</SectionLabel>
          <Choices<number> title="Text size" value={profile.textScale}
            items={[["Normal", 1], ["Large", 1.15], ["XL", 1.3]]}
            select={textScale => change({ textScale })} />
          <Text style={[type.bodyBold, { fontSize: 18 * profile.textScale, lineHeight: 30 }]}>Quick actions</Text>
        </Card>
        <Card style={styles.section}>
          <SectionLabel>Voice speed</SectionLabel>
          <Choices<number> title="Voice speed" value={profile.voiceRate}
            items={[["Slower", .85], ["Normal", 1], ["Faster", 1.15]]}
            select={voiceRate => change({ voiceRate })} />
          <SectionLabel>Speech language</SectionLabel>
          <Choices<string> title="Speech language" value={profile.language}
            items={[["English", "en"], ["Русский", "ru"]]} select={language => change({ language })} />
          <Text style={type.sub}>Changes the speech voice and dictation language. Menus and built-in commands are in English.</Text>
          <PillButton kind="soft" height={52} label="Hear a sample"
            icon={<Ionicons name="volume-high" size={20} color={colors.terra} />}
            onPress={() => speak(profile.language === "ru" ? "Привет! Чем я могу помочь?" : "Hello, I’m VICA. How can I help?")} />
        </Card>
        <Card style={styles.section}>
          <SectionLabel>My people</SectionLabel>
          {contacts.length === 0 && <Text style={type.body}>Add a trusted contact for quick calls or texts from SOS.</Text>}
          {contacts.map(c => (
            <View key={c.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyBold}>{c.name}</Text>
                  <Text style={type.sub}>{c.phone}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={"Remove " + c.name}
                  onPress={() => setRemoveId(c.id)} style={{ padding: 11 }}>
                  <Ionicons name="trash-outline" size={22} color={colors.red} />
                </Pressable>
              </View>
              {removeId === c.id && <>
                <PillButton label="Confirm removal" height={48} kind="red" onPress={() => {
                  setState(s => ({ contacts: s.contacts.filter(x => x.id !== c.id) }));
                  setRemoveId("");
                }} />
                <PillButton label="Cancel" kind="soft" height={48} onPress={() => setRemoveId("")} />
              </>}
            </View>
          ))}
          <PillButton label="Open SOS contacts" height={52} kind="outline" onPress={() => router.push("/sos")} />
        </Card>
        <Row title="Family view" subtitle="Review information on this device" right={next}
          icon={<Ionicons name="people" size={22} color={colors.terra} />} onPress={() => router.push("/family")} />
        <Row title="Wearable demo" subtitle="Explore simulated readings" right={next}
          icon={<Ionicons name="watch" size={22} color={colors.terra} />} onPress={() => router.push("/pair")} />
        {Platform.OS !== "web" && <Card style={styles.section}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={[type.bodyBold, { flex: 1 }]}>Motion check-ins</Text>
            <Switch value={!!profile.fallDetectionEnabled} onValueChange={motion} accessibilityLabel="Motion check-ins" />
          </View>
          <Text style={type.sub}>While the app is open, a sudden jolt can bring up a check-in. This can miss falls or trigger by mistake. Nobody is contacted automatically.</Text>
          {!!error && <Text accessibilityRole="alert" style={type.body}>{error}</Text>}
        </Card>}
        <Text style={type.sub}>This device stores preferences, contacts, medicines and health entries. Anyone with access to this app can view them.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.screen, paddingTop: 6, gap: 14, paddingBottom: 36 },
  section: { padding: 16, gap: 12 },
  choice: { flexGrow: 1, flexBasis: 64, minHeight: 50, borderRadius: 16, backgroundColor: colors.bg,
    borderWidth: 1, borderColor: colors.fieldBorder, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.terraFaintBg, borderWidth: 1.5, borderColor: colors.terra },
});
