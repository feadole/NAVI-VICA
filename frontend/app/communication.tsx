import React, { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Keyboard, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "../components/Pressable";
import { Card, PillButton, ScreenHeader, SectionLabel } from "../components/ui";
import { colors, radius, space, type } from "../theme";
import { endVoice, useConversation } from "../lib/conversation";
import { allowSpeech, available, listen } from "../lib/recognition";
import { isSpeaking, onSpeech, speak, stop } from "../lib/speech";
import { getState, setState, subscribe } from "../lib/store";
import { CommunicationLanguage } from "../components/CommunicationLanguage";
import { localeLabel } from "../lib/communicationLanguages";

const states = {
  off: "Microphone off", starting: "Connecting…", ready: "Listening for captions",
  paused: "Paused during speech", retry: "Reconnecting…",
};
const defaults = ["Yes", "No", "Please wait", "I need help", "Please write it down", "Please repeat that", "Thank you"];
const ruDefaults = ["Да", "Нет", "Пожалуйста, подождите", "Мне нужна помощь", "Пожалуйста, напишите это", "Пожалуйста, повторите", "Спасибо"];
type Controls = { start: () => void; end: () => void };

/** A caption turn only updates this screen. Never dispatch words as commands. */
function useCaptions() {
  const { enabled } = useConversation();
  const [phase, setPhase] = useState<keyof typeof states>("off");
  const [notice, setNotice] = useState("");
  const [lines, setLines] = useState<string[]>([]);
  const [partial, setPartial] = useState("");
  const controls = useRef<Controls | null>(null);
  const clear = useCallback(() => { setLines([]); setPartial(""); }, []);
  useLayoutEffect(() => { if (enabled) controls.current?.end(); }, [enabled]);

  useFocusEffect(useCallback(() => {
    let active = false;
    let granted = false;
    let generation = 0;
    let failures = 0;
    let release: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function detach() {
      generation++;
      clearTimeout(timer);
      release?.();
      release = undefined;
      setPartial("");
    }
    function end() {
      active = granted = false;
      detach();
      setPhase("off");
    }
    function fail(message: string) {
      end();
      setNotice(message);
    }
    function schedule(delay: number, retry = false) {
      clearTimeout(timer);
      if (!active || !granted || isSpeaking() || release) return;
      setPhase(retry ? "retry" : "starting");
      timer = setTimeout(begin, delay);
    }
    function lost(code: string) {
      detach();
      if (["not-allowed", "permission-denied", "service-not-allowed"].includes(code)) {
        fail("Allow microphone and speech access in your settings, then start captions again.");
      } else if (code === "audio-capture") {
        fail("The microphone is busy. Close other recording apps and try again.");
      } else if (code === "language-not-supported") {
        fail("Try another caption language. Your device couldn’t recognize this one.");
      } else if (code === "no-speech" || code === "speech-timeout") {
        failures = 0;
        schedule(180);
      } else if (++failures <= 2) schedule(550 * failures, true);
      else fail("Speech recognition disconnected. Check your connection and start captions again.");
    }
    function begin() {
      if (!active || !granted || release || isSpeaking()) return;
      const token = ++generation;
      function display(text: string) {
        if (token !== generation) return;
        detach();
        failures = 0;
        setLines(previous => [...previous.slice(-29), text]);
        schedule(160);
      }
      try {
        const close = listen({
          ready() { if (token === generation) setPhase("ready"); },
          partial(text) { if (token === generation) setPartial(text); },
          final: display,
          interrupted(text) { display(text + "…"); },
          error(code) { if (token === generation) lost(code); },
        }, false, getState().profile.communicationLocale);
        if (token === generation) release = close;
        else close();
      } catch { if (token === generation) lost("unavailable"); }
    }
    async function start() {
      endVoice();
      end();
      setNotice("");
      if (!available()) return fail("Live captions need speech recognition. Try Safari or Chrome. You can still type and show a message below.");
      active = true;
      failures = 0;
      setPhase("starting");
      const token = generation;
      try {
        const allowed = await allowSpeech();
        if (token !== generation) return;
        if (!allowed) return lost("permission-denied");
        granted = true;
        if (isSpeaking()) setPhase("paused");
        else begin();
      } catch { if (token === generation) lost("permission-denied"); }
    }
    controls.current = { start, end };
    const off = onSpeech(event => {
      if (!active || !granted) return;
      if (event.text) { detach(); setPhase("paused"); }
      else schedule(330);
    });
    function leave() {
      end();
      clear();
      setNotice("");
    }
    const sub = AppState.addEventListener("change", state => { if (state === "background") leave(); });
    const hidden = () => { if (document.hidden) leave(); };
    if (Platform.OS === "web") document.addEventListener("visibilitychange", hidden);
    return () => {
      controls.current = null;
      off();
      sub.remove();
      if (Platform.OS === "web") document.removeEventListener("visibilitychange", hidden);
      leave();
    };
  }, [clear]));

  return { phase, notice, lines, partial, clear,
    end: () => controls.current?.end(),
    toggle: () => phase === "off" ? controls.current?.start() : controls.current?.end() };
}

function Captions({ phase, notice, lines, partial, clear, toggle }: ReturnType<typeof useCaptions>) {
  const active = phase !== "off";
  const locale=useSyncExternalStore(subscribe,()=>getState().profile.communicationLocale);
  const captions = useRef<ScrollView>(null);
  return (
    <Card style={styles.panel}>
      <SectionLabel>Live captions</SectionLabel>
      {!active ? <>
        <CommunicationLanguage locale={locale}/>
        <Text style={type.sub}>Ask before listening. Speech may be processed online. Voice commands pause during captions.</Text>
      </> : <Text style={type.sub}>{locale?localeLabel(locale)+" · ":""}Captions may have errors and clear when you leave.</Text>}
      {(active || lines.length > 0) && (
        <ScrollView ref={captions} style={styles.captionWindow} nestedScrollEnabled
          onContentSizeChange={() => captions.current?.scrollToEnd({ animated: false })}>
          <Text style={type.bodyBold} accessibilityLiveRegion="polite">{states[phase]}</Text>
          <Text selectable style={styles.caption}>{lines.join("\n")}</Text>
          {!!partial && <Text style={[styles.caption, { color: colors.muted }]}>{partial}</Text>}
        </ScrollView>
      )}
      {!!notice && <Text accessibilityRole="alert" style={styles.error}>{notice}</Text>}
      <PillButton label={active ? "Stop captions" : "Start live captions"} onPress={toggle} height={52}
        icon={<Ionicons name={active ? "stop" : "mic"} color={colors.white} size={22} />} />
      {!!(lines.length || partial) && <PillButton label="Clear captions" kind="soft" onPress={clear} height={48} />}
    </Card>
  );
}

function QuickSpeak({ endCaptions }: { endCaptions: () => void }) {
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 370;
  const { profile } = useSyncExternalStore(subscribe, getState);
  const phrases = profile.phrases ?? (profile.language === "ru" ? ruDefaults : defaults);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<number>();
  const [feedback, setFeedback] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [showPhrases,setShowPhrases]=useState(false);
  const [display, setDisplay] = useState<{ value: string; draft: boolean } | null>(null);
  const playing = useRef(false);
  const field = useRef<TextInput>(null);

  useFocusEffect(useCallback(() => {
    function leave() {
      if (playing.current) stop();
      setDisplay(null);
      setFeedback("");
      setText("");
      setConfirm(false);
      setShowPhrases(false);
      setEditing(undefined);
    }
    const sub = AppState.addEventListener("change", state => { if (state === "background") leave(); });
    const hidden = () => { if (document.hidden) leave(); };
    if (Platform.OS === "web") document.addEventListener("visibilitychange", hidden);
    return () => {
      sub.remove();
      if (Platform.OS === "web") document.removeEventListener("visibilitychange", hidden);
      leave();
    };
  }, []));

  function show(message: string, draft = false) {
    if (!message.trim()) return setFeedback("Type a message first.");
    // The person looking at the card hasn't agreed to being recorded.
    endCaptions();
    endVoice();
    Keyboard.dismiss();
    setFeedback("");
    setConfirm(false);
    setDisplay({ value: message.trim(), draft });
  }

  function say(message: string) {
    if (!message.trim()) return setFeedback("Type what you want to say first.");
    Keyboard.dismiss();
    setFeedback("");
    const finish = () => { playing.current = false; };
    speak(message, { locale:profile.communicationLocale, private: true, force: true, intentional: true, onDone: finish, onStopped: finish,
      onError() { finish(); setFeedback("Audio didn’t play. Check the volume and speech settings."); } });
    playing.current = isSpeaking();
  }
  function change(index?: number) {
    setText(index === undefined ? "" : phrases[index]);
    setConfirm(false);
    setEditing(index);
    setFeedback("");
    if (index !== undefined) field.current?.focus();
  }
  function save(remove = false) {
    const value = text.trim();
    if (!remove && !value) return setFeedback("Type a phrase to save.");
    if (!remove && phrases.some((p, i) => i !== editing && p.toLowerCase() === value.toLowerCase())) {
      return setFeedback("This phrase is already in your list.");
    }
    const next = [...phrases];
    if (editing === undefined) next.unshift(value);
    else if (remove) next.splice(editing, 1);
    else next[editing] = value;
    setState(s => ({ profile: { ...s.profile, phrases: next } }));
    change();
    Keyboard.dismiss();
    setFeedback(remove ? "Phrase removed." : "Phrase saved.");
  }

  return (
    <Card style={styles.panel}>
      <SectionLabel>Show or speak a message</SectionLabel>
      <Text style={type.sub}>Show opens large text and turns off the microphone.</Text>
      <TextInput ref={field} accessibilityLabel="Message to show or speak" value={text} multiline
        autoComplete="off" autoCorrect={false} spellCheck={false}
        placeholder="Type a message" placeholderTextColor={colors.faint} style={styles.input}
        onChangeText={value => { setText(value); setFeedback(""); setConfirm(false); }} />
      <View style={[styles.row, fontScale > 1.2 && styles.stacked]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Show message" spokenLabel={false}
          style={styles.show} onPress={() => show(text, true)}>
          <Text style={type.button}>Show</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Speak message" spokenLabel={false}
          style={styles.speak} onPress={() => say(text)}>
          <Ionicons name="volume-high" size={22} color={colors.terraDeep} />
          <Text style={[type.button, { color: colors.terraDeep }]}>Speak</Text>
        </Pressable>
      </View>
      {(!!text || editing!==undefined) && <View style={styles.row}>
        {editing === undefined && !!text && <Pressable accessibilityRole="button" accessibilityLabel="Clear draft"
          spokenLabel={false} style={styles.edit} onPress={() => change()}>
          <Text style={[type.bodyBold, { color: colors.terraDeep }]}>Clear</Text>
        </Pressable>}
        <PillButton label={editing === undefined ? "Save phrase" : "Save changes"} kind="soft" height={48}
          onPress={() => save()} style={{ flexGrow: 1 }} />
      </View>}
      {editing !== undefined && <>
        {confirm && <Text accessibilityLiveRegion="polite" style={type.body}>Remove this phrase?</Text>}
        <View style={styles.row}>
          <PillButton label="Cancel" kind="soft" height={48} onPress={() => change()} />
          <PillButton label={confirm ? "Confirm removal" : "Remove"} kind="red" height={48}
            onPress={() => confirm ? save(true) : setConfirm(true)} />
        </View>
      </>}
      {!!feedback && <Text accessibilityLiveRegion="polite" style={type.bodyBold}>{feedback}</Text>}
      {!!phrases.length && <Pressable accessibilityRole="button" accessibilityLabel="Saved phrases" style={styles.row}
        accessibilityState={{expanded:showPhrases}} aria-expanded={showPhrases} onPress={()=>setShowPhrases(!showPhrases)}>
        <Text style={[type.bodyBold,{color:colors.cyan,paddingVertical:13}]}>Saved phrases</Text>
        <Ionicons name={showPhrases?"chevron-up":"chevron-down"} color={colors.cyan} size={18}/>
      </Pressable>}
      {!!phrases.length && showPhrases && <Text style={type.sub}>Tap a phrase to speak it or Show for large text.</Text>}
      {showPhrases && phrases.map((phrase, index) => (
        <View key={index} style={[styles.phraseRow, compact && styles.compactRow]}>
          <Pressable accessibilityRole="button" accessibilityLabel={phrase} accessibilityHint="Speak aloud"
            style={({ pressed }) => [styles.phrase, compact && styles.fullWidth, pressed && { backgroundColor: colors.terraSoft }]}
            onPress={() => say(phrase)} spokenLabel={false}>
            <Ionicons name="volume-high-outline" size={21} color={colors.terraDeep} />
            <Text style={[type.bodyBold, { flexShrink: 1 }]}>{phrase}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={"Show phrase " + (index + 1)}
            accessibilityHint={phrase} spokenLabel={false} style={styles.edit} onPress={() => show(phrase)}>
            <Text style={[type.bodyBold, { color: colors.terraDeep }]}>Show</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={"Edit phrase " + (index + 1)}
            style={styles.edit} onPress={() => change(index)}>
            <Text style={[type.bodyBold, { color: colors.terraDeep }]}>Edit</Text>
          </Pressable>
        </View>
      ))}
      {display && (
        <Modal visible animationType="none" onRequestClose={() => setDisplay(null)}>
          <SafeAreaView style={styles.board} accessibilityViewIsModal>
            <View style={styles.boardHeader}>
              <Text style={[type.body, { color: colors.muted, flexShrink: 1 }]}>Microphone off</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close message" spokenLabel={false}
                style={styles.close} onPress={() => setDisplay(null)}>
                <Ionicons name="close" size={24} color={colors.terraDeep} />
                <Text style={[type.bodyBold, { color: colors.terraDeep }]}>Close</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.messageArea}>
              <Text selectable style={[styles.message, display.value.length > 100 && styles.longMessage]}>
                {display.value}
              </Text>
            </ScrollView>
            {display.draft && <Pressable accessibilityRole="button" accessibilityLabel="Clear message"
              spokenLabel={false} style={styles.clear} onPress={() => { change(); setDisplay(null); }}>
              <Text style={type.button}>Clear message</Text>
            </Pressable>}
          </SafeAreaView>
        </Modal>
      )}
    </Card>
  );
}

export default function Communication() {
  const captions = useCaptions();
  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <ScreenHeader title="Communication" onBack={() => router.canGoBack() ? router.back() : router.replace("/tools")} />
      <ScrollView contentContainerStyle={styles.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <Captions {...captions} />
        <QuickSpeak endCaptions={captions.end} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.screen, paddingTop: 10, paddingBottom: 28, gap: 14 },
  panel: { padding: 16, gap: 12 },
  error: { ...type.body, color: colors.red },
  captionWindow: { minHeight: 100, maxHeight: 245, backgroundColor: colors.bg, borderRadius: radius.chip, padding: 10 },
  caption: { ...type.body, fontSize: 22, lineHeight: 30, color: colors.ink },
  input: { ...type.body, paddingHorizontal: 12, paddingVertical: 11, minHeight: 82, textAlignVertical: "top",
    backgroundColor: colors.card, borderRadius: radius.chip, borderWidth: 1.5, borderColor: colors.fieldBorder },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  stacked: { flexDirection: "column", alignItems: "stretch" },
  show: { flexGrow: 1, minWidth: 105, alignItems: "center", justifyContent: "center", minHeight: 52,
    padding: 8, backgroundColor: colors.terra, borderRadius: radius.chip },
  speak: { flexGrow: 1, minWidth: 105, flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 52,
    padding: 8, gap: 6, backgroundColor: colors.terraFaintBg, borderRadius: radius.chip },
  phraseRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  compactRow: { flexWrap: "wrap", justifyContent: "flex-end", rowGap: 0 },
  fullWidth: { flex: undefined, width: "100%" },
  phrase: { flex: 1, minHeight: 52, borderRadius: radius.chip, flexDirection: "row", alignItems: "center",
    gap: 8, backgroundColor: colors.terraFaintBg, paddingHorizontal: 12, paddingVertical: 10 },
  edit: { minHeight: 48, minWidth: 48, justifyContent: "center", alignItems: "center" },
  board: { flex: 1, backgroundColor: colors.white },
  boardHeader: { paddingHorizontal: space.screen, paddingVertical: 14, gap: 10, flexDirection: "row",
    alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderColor: colors.cardBorder },
  close: { flexDirection: "row", gap: 6, alignItems: "center", paddingHorizontal: 14, minHeight: 50,
    borderRadius: radius.chip, backgroundColor: colors.terraFaintBg },
  messageArea: { flexGrow: 1, justifyContent: "center", padding: space.screen },
  message: { ...type.bodyBold, fontSize: 44, lineHeight: 56, textAlign: "center", maxWidth: 940, alignSelf: "center" },
  longMessage: { fontSize: 32, lineHeight: 42, textAlign: "left" },
  clear: { margin: space.screen, minHeight: 56, alignItems: "center", justifyContent: "center",
    borderRadius: radius.chip, backgroundColor: colors.terra },
});
