import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable, Switch } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { allowMotion } from "../lib/motion";
import { canVibrate, cue } from "../lib/haptics";
import { colors, font, space, type } from "../theme";
import { Card, Row, SectionLabel, ScreenHeader, PillButton } from "../components/ui";
import { captureProfile, getState, setState, subscribe, type Profile } from "../lib/store";
import { speak, useSpokenFeedback } from "../lib/speech";
import { SpokenFeedback } from "../components/SpokenFeedback";
import { endVoice } from "../lib/conversation";
import { languages, language } from "../lib/languages";
import { Disclosure } from "../components/Disclosure";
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

// Keep the names in their native scripts while allowing searches in English.
const english = typeof Intl !== "undefined" && Intl.DisplayNames ?
  new Intl.DisplayNames("en",{type:"language"}) : undefined;
const searchKey = (s:string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").trim();

function WebVoices({profile,change}:{profile:Profile;change:(patch:Partial<Profile>)=>void}) {
  const [voices,setVoices]=useState<SpeechSynthesisVoice[]>([]);
  useEffect(()=>{
    const synth=globalThis.speechSynthesis;
    if(!synth)return;
    const update=()=>setVoices(synth.getVoices().filter(v=>v.lang.split(/[-_]/)[0].toLowerCase()===profile.language));
    update();
    synth.addEventListener?.("voiceschanged",update);
    return ()=>synth.removeEventListener?.("voiceschanged",update);
  },[profile.language]);
  if(!voices.length)return null;
  return <View style={{gap:6}}>
    <Text style={type.bodyBold}>Voice for replies</Text>
    <select aria-label="Voice for replies" value={profile.webVoice||""}
      onChange={event=>change({webVoice:event.target.value||undefined})}
      style={{width:"100%",fontSize:17,minHeight:48,color:colors.ink,backgroundColor:colors.card,borderRadius:10,padding:8}}>
      <option value="">Automatic</option>
      {voices.map((voice,i)=><option key={i} value={voice.voiceURI}>{voice.name} ({voice.lang}){voice.localService?"":" · online"}</option>)}
    </select>
    <Text style={type.sub}>Automatic includes recorded English prompts. An online voice may send text to its provider.</Text>
  </View>;
}

function SpeechLanguages({current,select}:{current:string; select:(code:string)=>void}) {
  const [query, setQuery] = useState("");
  const key = searchKey(query);
  const matches = Object.entries(languages).filter(([code,pack]) =>
    searchKey([code,pack.label,english?.of(code)].join(" ")).includes(key));
  return <>
    <Text style={type.sub}>Changes speech, common commands and shortcuts. Some screens stay in English. Voices depend on your device.</Text>
    <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Find a language"
      placeholder="Find a language" placeholderTextColor={colors.muted} style={styles.search}
      autoCorrect={false} autoCapitalize="none" returnKeyType="search" />
    {matches.length===0 && <Text accessibilityLiveRegion="polite" style={type.body}>No match. Try another name or language code.</Text>}
    {matches.map(([code,pack])=>{
      const translated = english?.of(code);
      const active = code===current;
      return <Row key={code} title={pack.label} selected={active}
        subtitle={translated!==pack.label?translated:undefined}
        right={active?<Ionicons name="checkmark-circle" size={23} color={colors.cyan}/>:undefined}
        onPress={()=>select(code)} />;
    })}
  </>;
}

export default function SettingsScreen() {
  const spoken = useSpokenFeedback();
  const { profile, contacts } = useSyncExternalStore(subscribe, getState);
  const [removeId, setRemoveId] = useState("");
  const { section: requested } = useLocalSearchParams<{section?:string}>();
  const [section, setSection] = useState(requested || "");
  const scroll = useRef<ScrollView>(null);
  useEffect(()=>{
    if (requested) {
      setSection(requested);
      router.setParams({section:undefined});
    }
  },[requested]);
  const group = (name:string) => ({
    scroll, open:section===name, onToggle:()=>{
      setRemoveId(""); setSection(section===name?"":name);
    }
  });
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
      <ScreenHeader title={language().labels.tileSettings} onBack={() => router.canGoBack() ? router.back() : router.replace("/home")} />
      <ScrollView ref={scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Card style={styles.section}>
          <View style={styles.controlRow}><Text style={[type.bodyBold,{flex:1}]}>Spoken feedback</Text><SpokenFeedback/></View>
          {!spoken && <Text style={type.sub}>Spoken alerts are off for all profiles here. Choose Listen to play a reply.</Text>}
        </Card>
        <Disclosure title="Text size" icon="text-outline" {...group("text")}>
          <Text style={type.sub}>Adjust text on Home and in the reader.</Text>
          <Choices<number> title="Text size" value={profile.textScale}
            items={[["Normal", 1], ["Large", 1.15], ["XL", 1.3]]}
            select={textScale => change({ textScale })} />
          <Text style={[type.bodyBold, { fontSize: 18 * profile.textScale, lineHeight: 30 }]}>Quick actions</Text>
        </Disclosure>
        <Disclosure title="Speech language" value={language().label} icon="chatbubble-outline" {...group("language")}>
          <SpeechLanguages current={profile.language} select={code=>{
            endVoice(); change({language:code,webVoice:undefined}); setSection("");
            scroll.current?.scrollTo({y:0,animated:false});
            speak(languages[code].label,{force:true,private:true});
          }}/>
        </Disclosure>
        <Row title="Live captions and messages" icon={<Ionicons name="chatbubbles-outline" size={22} color={colors.cyan}/>}
          onPress={()=>router.navigate("/communication")} right={next}/>
        <Disclosure title="Voice and buttons" icon="volume-high-outline" {...group("voice")}>
          {!spoken && <Text style={type.sub}>Turn on speech at the top of Settings to hear button names and replies.</Text>}
          <View style={styles.controlRow}>
            <Text style={[type.bodyBold,{flex:1}]}>Announce buttons</Text>
            <Switch accessibilityLabel="Announce buttons" disabled={!spoken} value={spoken && profile.announceButtons !== false}
              onValueChange={announceButtons=>{change({announceButtons}); if (announceButtons) speak("Announce buttons on.", {private:true,force:true});}} />
          </View>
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
          <SectionLabel>Pronounce VICA</SectionLabel>
          <Choices<"Veeka"|"Vaika"> title="Pronounce VICA" value={profile.voiceName||"Veeka"}
            items={[["Vee-ka","Veeka"],["Vai-ka","Vaika"]]} select={voiceName=>change({voiceName})}/>
          {Platform.OS==="web"&&<WebVoices profile={profile} change={change}/>}
          <SectionLabel>Voice speed</SectionLabel>
          <Choices<number> title="Voice speed" value={profile.voiceRate}
            items={[["Slower", .85], ["Normal", 1], ["Faster", 1.15]]}
            select={voiceRate => change({ voiceRate })} />
          <PillButton kind="soft" height={52} label="Hear a sample"
            icon={<Ionicons name="volume-high" size={20} color={colors.cyan} />}
            spokenLabel={false} onPress={() => speak(profile.language==="en"?"Hi, I’m VICA. I’m here, and I’m listening.":languages[profile.language]?.labels.yes[0] || "Hello, I’m VICA.",{intentional:true,force:true,private:true})} />
          <Text style={type.sub}>VICA listens again after each reply. Say “stop listening” to finish. Your speech service may process audio online.</Text>
        </Disclosure>
        <Disclosure title="Vibration and alerts" icon="notifications-outline" {...group("alerts")}>
          <View style={styles.controlRow}>
            <Text style={[type.bodyBold,{flex:1}]}>Vibration</Text>
            <Switch accessibilityLabel="Vibration" disabled={!canVibrate()} value={canVibrate() && profile.hapticFeedback !== false}
              onValueChange={hapticFeedback=>change({hapticFeedback})} />
          </View>
          {canVibrate() ? <PillButton label="Test vibration" kind="soft" onPress={()=>{
            const message = cue("warning",true) ? "Did you feel the warning pattern?" : "This device declined vibration.";
            setTest(message); speak(message,{force:true,private:true});
          }}/> : <Text style={type.sub}>Vibration is unavailable in this browser. Check the screen for alerts.</Text>}
          {!!test && <Text accessibilityLiveRegion="polite" style={type.sub}>{test}</Text>}
          <View style={styles.controlRow}>
            <Text style={[type.bodyBold,{flex:1}]}>Strong jolt alerts</Text>
            <Switch accessibilityLabel="Strong jolt alerts" value={!!profile.impactAlerts} onValueChange={value=>motion(value,"impactAlerts")} />
          </View>
          <Text style={type.sub}>Uses phone motion while VICA is open. A sharp jolt can trigger a warning. A bump can be missed, and ordinary movement can trigger an alert.</Text>
          {Platform.OS !== "web" && <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={[type.bodyBold, { flex: 1 }]}>Motion check-ins</Text>
              <Switch value={!!profile.fallDetectionEnabled} onValueChange={motion} accessibilityLabel="Motion check-ins" />
            </View>
            <Text style={type.sub}>While the app is open, a sudden jolt can bring up a check-in. This can miss falls or trigger by mistake. Nobody is contacted automatically.</Text>
          </>}
        </Disclosure>
        {!!error && <Text accessibilityRole="alert" style={type.body}>{error}</Text>}
        <Disclosure title="My people" icon="people" {...group("contacts")}>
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
        </Disclosure>
        <Disclosure title="More options" icon="options-outline" value="Account, family and chat" {...group("account")}>
          <Row title="Account" subtitle="Switch accounts or sign out" right={next} onPress={() => router.navigate("/account")} />
          <Row title="Personalize Home" subtitle="Edit name and favorite tool"
            onPress={() => router.push("/setup")} right={next} />
          <Row title="Family view" subtitle="Review information on this device" right={next}
            icon={<Ionicons name="people" size={22} color={colors.terraDeep} />} onPress={() => router.push("/family")} />
          <Row title="Reading history" subtitle="Review pulse and blood pressure entries" right={next}
            icon={<Ionicons name="watch" size={22} color={colors.terraDeep} />} onPress={() => router.push("/pair")} />
          <Text style={type.sub}>This device stores preferences, contacts, medicines and health entries. Sign out after use on a shared device.</Text>
          <OfflineChat />
        </Disclosure>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  controlRow:{flexDirection:"row",alignItems:"center",gap:10,minHeight:44},
  body: { padding: space.screen, paddingTop: 6, gap: 10, paddingBottom: 36 },
  section: { paddingHorizontal: 14, paddingVertical:10, gap:8 },
  search:{ ...type.body, paddingHorizontal:12, borderWidth:1, borderColor:colors.fieldBorder, borderRadius:12, minHeight:50 },
  choice: { flexGrow: 1, flexBasis: 64, minHeight: 50, borderRadius: 16, backgroundColor: colors.bg,
    borderWidth: 1, borderColor: colors.fieldBorder, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.terraFaintBg, borderWidth: 1.5, borderColor: colors.terra },
});
