import React, { useState } from "react";
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text,
  TextInput, View, useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, font, space, type } from "../theme";
import { ScreenHeader } from "../components/ui";
import { VoiceOrb } from "../components/VoiceOrb";
import { handleUtterance } from "../lib/brain";
import { useDictation } from "../lib/recognition";
import { speak } from "../lib/speech";

const suggestions = [
  { icon: "navigate-outline", label: "Find a pharmacy" },
  { icon: "scan-outline", label: "What’s around me?" },
  { icon: "time-outline", label: "What time is it?" },
] as const;

export default function ListenScreen() {
  const { height } = useWindowDimensions();
  const [draft, setDraft] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const voice = useDictation((text) => setDraft((old) => [old.trim(), text].filter(Boolean).join(" ")));
  const active = voice.phase !== "idle";
  const listening = voice.phase === "listening";
  const canSend = !!draft.trim() && !busy && !active;

  async function send(raw: string) {
    const text = raw.trim();
    if (!text || busy || active) return;
    voice.clearNotice();
    if (text === draft.trim()) setDraft("");
    setQuestion(text);
    setAnswer("");
    setBusy(true);
    try {
      const reply = await handleUtterance(text);
      setAnswer(reply.text);
    } catch {
      setAnswer("I couldn’t finish that request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const title = {
    starting: "Starting microphone…",
    listening: "I’m listening",
    finishing: "Finishing up…",
    idle: busy ? "One moment…" : "How can I help?",
  }[voice.phase];
  const hint = voice.available
    ? "Your device may process speech online. You can edit before sending."
    : "Voice input isn’t available here. Type below or choose a question.";

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScreenHeader title="Talk to VICA" onBack={() => router.canGoBack() ? router.back() : router.replace("/home")} />
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <VoiceOrb size={height < 720 || question ? 108 : 150} />
            <Text accessibilityLiveRegion="polite" style={[type.h2, styles.center]}>{title}</Text>
            <Text accessibilityLiveRegion="polite" style={[styles.hint, voice.preview && styles.preview]}>
              {active ? voice.preview || "You can cancel at any time." : voice.notice || hint}
            </Text>
            {voice.available && (
              <View style={styles.controls}>
                {(!active || listening) && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={listening ? voice.finish : voice.start}
                    style={({ pressed }) => [styles.speak, (pressed || busy) && styles.dim]}
                  >
                    <Ionicons name={listening ? "stop" : "mic"} color={colors.white} size={22} />
                    <Text style={styles.speakText}>{listening ? "Finish" : "Tap to speak"}</Text>
                  </Pressable>
                )}
                {active && (
                  <Pressable accessibilityRole="button" onPress={voice.cancel} style={styles.cancel}>
                    <Text style={type.bodyBold}>Cancel</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
          {!active && (question ? (
            <View style={styles.exchange}>
              <Text style={styles.question}>{question}</Text>
              {answer ? (
                <View style={styles.response}>
                  <Text style={type.body} accessibilityLiveRegion="polite">{answer}</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => speak(answer)}
                    style={({ pressed }) => [styles.replay, pressed && styles.dim]}
                  >
                    <Ionicons name="volume-medium-outline" color={colors.terra} size={22} />
                    <Text style={[type.bodyBold, styles.accent]}>Read again</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : (
            <View style={styles.suggestions}>
              <Text style={type.label}>Try asking</Text>
              {suggestions.map(({ label, icon }) => (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  onPress={() => send(label)}
                  style={({ pressed }) => [styles.suggestion, pressed && styles.dim]}
                >
                  <Ionicons name={icon} color={colors.terra} size={22} />
                  <Text style={[type.bodyBold, styles.grow]}>{label}</Text>
                  <Ionicons name="arrow-forward" color={colors.muted} size={18} />
                </Pressable>
              ))}
            </View>
          ))}
        </ScrollView>
        <View style={styles.composer}>
          <TextInput
            value={draft}
            editable={!active}
            onChangeText={(text) => { setDraft(text); voice.clearNotice(); }}
            onSubmitEditing={() => send(draft)}
            placeholder="Type a message"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Message to VICA"
            returnKeyType="send"
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !canSend }}
            disabled={!canSend}
            style={({ pressed }) => [styles.send, !canSend && styles.disabled, pressed && styles.dim]}
            onPress={() => send(draft)}
          >
            <Ionicons name="arrow-up" size={25} color={canSend ? colors.white : colors.muted} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: space.screen, paddingBottom: 16, flexGrow: 1, gap: 20 },
  hero: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 10 },
  center: { textAlign: "center" },
  hint: { fontFamily: font.body, fontSize: 16, lineHeight: 22, textAlign: "center", color: colors.muted, maxWidth: 340 },
  preview: { fontSize: 19, lineHeight: 26, color: colors.ink },
  controls: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", justifyContent: "center", gap: 12, marginTop: 6 },
  speak: {
    backgroundColor: colors.terra, paddingHorizontal: 24, paddingVertical: 12, minHeight: 54,
    alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 9, borderRadius: 28,
  },
  speakText: { fontFamily: font.bodyBold, fontSize: 18, color: colors.white },
  dim: { opacity: 0.72 },
  cancel: { paddingHorizontal: 12, minHeight: 48, justifyContent: "center" },
  suggestions: { gap: 9 },
  suggestion: {
    minHeight: 56, flexDirection: "row", alignItems: "center", gap: 13,
    paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, backgroundColor: colors.card,
    borderWidth: 1, borderColor: colors.cardBorder,
  },
  grow: { flex: 1 },
  exchange: { gap: 12 },
  question: {
    ...type.body, alignSelf: "flex-end", maxWidth: "90%", backgroundColor: colors.terra, color: colors.white,
    paddingHorizontal: 16, paddingVertical: 11, borderRadius: 20, borderBottomRightRadius: 5,
  },
  response: {
    alignSelf: "flex-start", maxWidth: "94%", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4,
    backgroundColor: colors.card, borderRadius: 20, borderBottomLeftRadius: 5, gap: 2,
  },
  replay: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 7, alignSelf: "flex-start" },
  accent: { color: colors.terra },
  composer: {
    flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: space.screen,
    borderWidth: 1, borderColor: colors.fieldBorder, borderRadius: 30, backgroundColor: colors.card,
    marginTop: 6, marginBottom: 12, padding: 6,
  },
  input: { flex: 1, minHeight: 48, fontFamily: font.body, fontSize: 17, color: colors.ink, paddingLeft: 12 },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.terra },
  disabled: { backgroundColor: colors.bg },
});
