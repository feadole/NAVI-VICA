import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Animated, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { VoiceOrb, VoiceWaves, WaveMark } from "../components/VoiceOrb";
import { colors, font, space } from "../theme";
import { getState, subscribe } from "../lib/store";

import { actions } from "../lib/actions";

function TalkButton({ size }: { size: number }) {
  const [canAnimate, setCanAnimate] = useState(false);
  const focus = useIsFocused();
  const breath = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => setCanAnimate(!reduced));
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", reduced => setCanAnimate(!reduced));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!canAnimate || !focus) return;
    const loop = Animated.loop(Animated.sequence([1, 0].map(toValue =>
      Animated.timing(breath, { toValue, useNativeDriver: true, isInteraction: false, duration: 2300 })
    )));
    loop.start();
    return () => loop.stop();
  }, [breath, canAnimate, focus]);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Talk to VICA"
      onPress={() => router.push("/listen")}
      style={({ pressed }) => [styles.hero, size < 130 && { gap: 5 }, pressed && { opacity: 0.84 }]}>
      <View style={[styles.stage, { height: size + 22 }]}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}><VoiceWaves /></View>
        <View style={[styles.halo, { width: size + 26, height: size + 26 }]} />
        <View style={[styles.halo, { width: size + 6, height: size + 6, backgroundColor: "#FFFFFFBD" }]} />
        <Animated.View style={{ transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1.025] }) }] }}>
          <VoiceOrb size={size} />
        </Animated.View>
      </View>
      <View style={styles.prompt}>
        <Ionicons name="mic" size={18} color={colors.terra} />
        <Text style={styles.promptText}>Tap to talk to VICA</Text>
      </View>
    </Pressable>
  );
}

export default function Home() {
  const { height, width, fontScale } = useWindowDimensions();
  const { profile, medicines } = useSyncExternalStore(subscribe, getState);
  const scale = profile.textScale;
  const compact = height < 785 || (medicines.length > 0 && height < 900);
  const small = height < 695;
  const tiny = height < 610;
  const first = profile.firstTool;
  const tools = [...actions].sort((a, b) => Number(b.path === first) - Number(a.path === first));
  const singleColumn = width / (scale * fontScale) < 280;
  const pending = medicines.filter(m => !m.takenToday)
    .sort((a, b) => a.hour * 60 + a.minute - b.hour * 60 - b.minute)[0];
  const size = Math.min(196, width * .51, Math.max(96, height * (small ? .18 : .214)));
  const pad = (v: number) => String(v).padStart(2, "0");

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <View style={[styles.top, tiny && { paddingTop: 6, paddingBottom: 2 }]}>
        <View style={styles.brand}>
          <View style={styles.logo}><WaveMark size={24} /></View>
          <Text style={styles.wordmark}>NAVI-VICA</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="SOS emergency options" onPress={() => router.push("/sos")}
          style={({ pressed }) => [styles.sos, pressed && { opacity: 0.6 }]}>
          <Ionicons name="call" color={colors.red} size={17} />
          <Text style={styles.sosText}>SOS</Text>
        </Pressable>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, small && { paddingBottom: 10 }]}>
        <View style={{ flexGrow: 1, justifyContent: "center", paddingVertical: small ? 6 : compact ? 12 : 22 }}>
          <Text accessibilityRole="header" style={[styles.title, small && { marginBottom: 8 }, { fontSize: (width < 365 ? 27 : 32) * scale }]}>
            {profile.name ? "Hello, " + profile.name : "How can I help?"}
          </Text>
          <TalkButton size={size} />
        </View>
        <View style={[styles.tools, tiny && { gap: 2 }]}>
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { fontSize: 20 * scale }]}>Quick actions</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="All tools" onPress={() => router.push("/tools")} style={styles.all}>
              <Text style={styles.allText}>All tools</Text>
              <Ionicons name="chevron-forward" size={17} color={colors.terra} />
            </Pressable>
          </View>
          <View style={[styles.grid, tiny && { gap: 8 }]}>
            {tools.map(action => (
              <Pressable key={action.path} accessibilityRole="button" accessibilityLabel={action.label}
                onPress={() => router.navigate(action.path)}
                style={({ pressed }) => [styles.tile, {
                  minHeight: small ? 68 : compact ? 104 : 122, flexBasis: singleColumn ? "100%" : "45%",
                  padding: small ? 10 : compact ? 13 : 16, gap: small ? 4 : 10, backgroundColor: pressed ? action.bg : colors.card,
                }]}>
                <View style={styles.tileTop}>
                  <View style={[styles.symbol, small && { width: 34, height: 34, borderRadius: 11 }, { backgroundColor: action.bg }]}>
                    <Ionicons name={action.icon} size={24} color={action.color} />
                  </View>
                  <Ionicons name="arrow-forward" color="#7C84A0" size={19} style={{ transform: [{ rotate: "-45deg" }] }} />
                </View>
                <Text style={[styles.tileLabel, { fontSize: (small ? 16 : 18) * scale }]}>{action.label}</Text>
              </Pressable>
            ))}
          </View>
          {!!medicines.length && (
            <Pressable accessibilityRole="button" style={styles.reminder} onPress={() => router.navigate("/meds")}>
              <Ionicons name="time-outline" size={21} color={colors.terraDeep} />
              <Text style={styles.reminderText}>{pending
                ? pad(pending.hour) + ":" + pad(pending.minute) + "  ·  " + pending.name
                : "All medicines marked taken today"}</Text>
              <Ionicons name="chevron-forward" color={colors.terraDeep} size={18} />
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1, paddingBottom: 22 },
  top: { paddingHorizontal: space.screen, paddingTop: 13, paddingBottom: 7, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { flexDirection: "row", alignItems: "center", gap: 9, flexShrink: 1 },
  logo: { width: 35, height: 35, borderRadius: 12, backgroundColor: colors.terra, alignItems: "center", justifyContent: "center" },
  wordmark: { fontFamily: font.heading, fontSize: 19, letterSpacing: -.5, color: colors.ink, flexShrink: 1 },
  sos: { flexDirection: "row", gap: 7, alignItems: "center", backgroundColor: colors.redFaint, borderWidth: 1, borderColor: "#FBCFDB", borderRadius: 26, minHeight: 44, paddingHorizontal: 15 },
  sosText: { fontFamily: font.heading, color: colors.red, fontSize: 15 },
  title: { textAlign: "center", fontFamily: font.heading, letterSpacing: -1.1, color: colors.ink, paddingHorizontal: 15, marginBottom: 20 },
  hero: { alignItems: "center", gap: 16 },
  stage: { alignItems: "center", justifyContent: "center", width: "100%" },
  halo: { position: "absolute", backgroundColor: "#E1E5FEA6", borderRadius: 200, borderColor: "#DCE1FF", borderWidth: 1 },
  prompt: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, minHeight: 32 },
  promptText: { fontFamily: font.bodyBold, color: colors.terraDeep, fontSize: 17 },
  tools: { paddingHorizontal: space.screen, gap: 8 },
  section: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  sectionTitle: { fontFamily: font.heading, letterSpacing: -.5, color: colors.ink, flexShrink: 1 },
  all: { flexDirection: "row", alignItems: "center", gap: 3, minHeight: 44 },
  allText: { fontFamily: font.bodyBold, color: colors.terra, fontSize: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: {
    flexGrow: 1, borderRadius: 22, gap: 10, justifyContent: "space-between",
    borderWidth: 1, borderColor: colors.cardBorder,
    shadowColor: "#222B62", shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, shadowOpacity: .05, elevation: 1,
  },
  tileTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  symbol: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 15 },
  tileLabel: { fontFamily: font.heading, color: colors.ink, letterSpacing: -.45 },
  reminder: { padding: 14, flexDirection: "row", alignItems: "center", gap: 10, marginTop: 5, borderRadius: 19, backgroundColor: colors.terraFaintBg },
  reminderText: { flex: 1, fontFamily: font.bodyBold, color: colors.terraDeep, fontSize: 16 },
});
