import React, { useState, useSyncExternalStore } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Pressable, Switch } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { allowMotion } from "../lib/motion";
import { canVibrate, cue } from "../lib/haptics";
import { colors, font, space, type } from "../theme";
import { Card, Row, SectionLabel, ScreenHeader, PillButton } from "../components/ui";
import { captureProfile, getState, setState, subscribe, type Profile } from "../lib/store";
import { speak, useSpokenFeedback } from "../lib/speech";
import { SpokenFeedback } from "../components/SpokenFeedback";
import { endVoice } from "../lib/conversation";
import { languages } from "../lib/languages";
import { OfflineChat } from "../components/OfflineChat";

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
  const spoken = useSpokenFeedback();
  const { profile, contacts } = useSyncExternalStore(subscribe, getState);
  const [removeId, setRemoveId] = useState("");
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const change = (patch: Partial<Profile>) => setState(s => ({ profile: { ...s.profile, ...patch } }));
  const next = <Ionicons name="chevron-forward" color={colors.muted} size={19} />;

  const [test, setTest] = useState("");
  async function motion(enabled: boolean, key: "impactAlerts" | "fallDetectionEnabled" = "fallDetectionEnabled") {
    const current = captureProfile();
    setError("");
    if (enabled && !await allowMotion()) {
      if (current()) {
        const message = "Motion access is unavailable. Check your device permissions.";
        setError(message);
        speak(message,{private:true,force:true});
      }
      return;
    }
    if (current()) change({ [key]: enabled });
  }

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <ScreenHeader title="Settings" onBack={() => router.canGoBack() ? router.back() : router.replace("/home")} />
      <ScrollView contentContainerStyle={styles.body}>
        <Row title={profile.name || "Personalize Home"} subtitle="Edit name and favorite tool"
          onPress={() => router.push("/setup")} right={next}
          icon={<Ionicons name="person" size={22} color={colors.terraDeep} />} />
        <Card style={styles.section}>
          <View style={styles.controlRow}><Text style={[type.bodyBold,{flex:1}]}>Spoken feedback</Text><SpokenFeedback/></View>
          <Text style={type.body}>Speech off silences automatic replies, button names and spoken alerts. You can still choose Listen, Speak or Read aloud. This choice applies to every profile in this browser.</Text>
        </Card>
        <Row title="Live captions and messages" subtitle="Follow speech or show someone a message in large text"
          onPress={()=>router.navigate("/communication")} right={next}/>
        <Row title="Account" subtitle="Switch accounts or sign out" right={next} onPress={() => router.navigate("/account")} />
        <Card style={styles.section}>
          <SectionLabel>Button feedback</SectionLabel>
          <View style={styles.controlRow}>
            <Text style={[type.bodyBold,{flex:1}]}>Announce buttons</Text>
            <Switch accessibilityLabel="Announce buttons" disabled={!spoken} value={spoken && profile.announceButtons !== false}
              onValueChange={announceButtons=>{change({announceButtons}); if (announceButtons) speak("Announce buttons on.", {private:true,force:true});}} />
          </View>
          <Text style={type.sub}>When speech is on, VICA can read controls as you press them. Native screen readers handle their own button feedback.</Text>
          <View style={styles.controlRow}>
            <Text style={[type.bodyBold,{flex:1}]}>Vibration</Text>
            <Switch accessibilityLabel="Vibration" disabled={!canVibrate()} value={canVibrate() && profile.hapticFeedback !== false}
              onValueChange={hapticFeedback=>change({hapticFeedback})} />
          </View>
          {canVibrate() ? <PillButton label="Test vibration" kind="soft" onPress={()=>{
            const message = cue("warning",true) ? "Did you feel the warning pattern?" : "This device declined vibration.";
            setTest(message); speak(message,{force:true,private:true});
          }}/> : <Text style={type.sub}>Vibration is unavailable in this browser. Check the screen for alerts.</Text>}
          {!!test && <Text style={type.sub}>{test}</Text>}
          <View style={styles.controlRow}>
            <Text style={[type.bodyBold,{flex:1}]}>Strong jolt alerts</Text>
            <Switch accessibilityLabel="Strong jolt alerts" value={!!profile.impactAlerts} onValueChange={value=>motion(value,"impactAlerts")} />
          </View>
          <Text style={type.sub}>Uses phone motion while VICA is open. A sharp jolt can trigger a warning. A bump can be missed, and ordinary movement can trigger an alert.</Text>
          {!!error && <Text accessibilityRole="alert" style={type.body}>{error}</Text>}
        </Card>
        <Card style={styles.section}>
          <SectionLabel>Voice sessions</SectionLabel>
          <Text style={type.body}>Tap the microphone once. VICA listens again after each reply, even after a quiet pause. Try “hello” or “I need help”. Say “stop listening” to finish.</Text>
          <Text style={type.sub}>Your speech service may process audio online. Document text stays out of the chat. Open Account to enter sign-in details privately.</Text>
          <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
            <Text style={[type.bodyBold,{flex:1}]}>Read typed replies aloud</Text>
            <Switch accessibilityLabel="Read typed replies aloud" disabled={!spoken} value={spoken && profile.voiceReplies !== false} onValueChange={voiceReplies=>change({voiceReplies})}/>
          </View>
          {Platform.OS !== "web" && <>
            <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
              <Text style={[type.bodyBold,{flex:1}]}>Listen after the opening greeting</Text>
              <Switch accessibilityLabel="Listen after the opening greeting" value={!!profile.listenOnLaunch}
                onValueChange={listenOnLaunch=>change({listenOnLaunch})}/>
            </View>
            <Text style={type.sub}>When you launch the app on Home, VICA will announce that the mic is starting. You can use your phone’s voice assistant to open NAVI-VICA.</Text>
            <View style={{flexDirection:"row",alignItems:"center",gap:10}}>
              <Text style={[type.bodyBold,{flex:1}]}>Continue with screen locked</Text>
              <Switch accessibilityLabel="Continue with screen locked" value={!!profile.allowLockScreen}
                onValueChange={allowLockScreen=>{endVoice();change({allowLockScreen});}}/>
            </View>
            <Text style={type.sub}>Experimental. Start a new session while unlocked. Requires on-device recognition. While locked, say “Hey VICA” for the time or date. Background audio can be interrupted and uses battery. Say “stop listening” to end. A powered-off phone cannot listen.</Text>
          </>}
        </Card>
        <Card style={styles.section}>
          <SectionLabel>Home and reader text size</SectionLabel>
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
          <Row title={languages[profile.language]?.label || "English"} subtitle="Change speech language"
            onPress={()=>setPicking(!picking)} right={next}/>
          {picking && Object.entries(languages).map(([code,pack])=>
            <Row key={code} title={pack.label} selected={profile.language===code} onPress={()=>{
              endVoice(); change({language:code}); setPicking(false); speak(pack.labels.yes[0],{force:true});
            }}/>)}
          <Text style={type.sub}>Recognition and speech depend on installed voices. The home shortcuts and common commands use your selected language. Some tools and replies are in English.</Text>
          <PillButton kind="soft" height={52} label="Hear a sample"
            icon={<Ionicons name="volume-high" size={20} color={colors.cyan} />}
            onPress={() => speak(languages[profile.language]?.labels.yes[0] || "Hello, I’m VICA.",{intentional:true,force:true})} />
        </Card>
        <OfflineChat />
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
                  <Ionicons name="trash-outline" size={22} color={colors.rose} />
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
          icon={<Ionicons name="people" size={22} color={colors.terraDeep} />} onPress={() => router.push("/family")} />
        <Row title="Reading history" subtitle="Review pulse and blood pressure entries" right={next}
          icon={<Ionicons name="watch" size={22} color={colors.terraDeep} />} onPress={() => router.push("/pair")} />
        {Platform.OS !== "web" && <Card style={styles.section}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={[type.bodyBold, { flex: 1 }]}>Motion check-ins</Text>
            <Switch value={!!profile.fallDetectionEnabled} onValueChange={motion} accessibilityLabel="Motion check-ins" />
          </View>
          <Text style={type.sub}>While the app is open, a sudden jolt can bring up a check-in. This can miss falls or trigger by mistake. Nobody is contacted automatically.</Text>
        </Card>}
        <Text style={type.sub}>This device stores preferences, contacts, medicines and health entries. Anyone with access to this app can view them.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  controlRow:{flexDirection:"row",alignItems:"center",gap:10,minHeight:44},
  body: { padding: space.screen, paddingTop: 6, gap: 14, paddingBottom: 36 },
  section: { padding: 16, gap: 12 },
  choice: { flexGrow: 1, flexBasis: 64, minHeight: 50, borderRadius: 16, backgroundColor: colors.bg,
    borderWidth: 1, borderColor: colors.fieldBorder, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.terraFaintBg, borderWidth: 1.5, borderColor: colors.terra },
});
