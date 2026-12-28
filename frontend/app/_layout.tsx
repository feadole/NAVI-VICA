import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Stack, router, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View, ActivityIndicator, Platform, Text, Pressable, StyleSheet, Keyboard } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFonts } from "expo-font";
import { Manrope_700Bold } from "@expo-google-fonts/manrope/700Bold";
import { Manrope_800ExtraBold } from "@expo-google-fonts/manrope/800ExtraBold";
import { AtkinsonHyperlegible_400Regular } from "@expo-google-fonts/atkinson-hyperlegible/400Regular";
import { AtkinsonHyperlegible_700Bold } from "@expo-google-fonts/atkinson-hyperlegible/700Bold";
import { colors, font } from "../theme";
import { loadState, getState, subscribe, refreshMedicines } from "../lib/store";
import { initAlarms, attachAlarmResponses } from "../lib/alarms";
import { onHealthAlert } from "../lib/health";
import { startFallDetection, stopFallDetection } from "../lib/fall";

export const unstable_settings = { initialRouteName: "home" };

const tabs = [
  ["/home", "Home", "home", "home-outline"],
  ["/navigate", "Navigate", "navigate", "navigate-outline"],
  ["/chat", "Chat", "chatbubble-ellipses", "chatbubble-ellipses-outline"],
  ["/health", "Health", "heart", "heart-outline"],
  ["/settings", "Settings", "settings", "settings-outline"],
] as const;

function TabBar() {
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboard(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (keyboard || ["/alarm", "/fall", "/pulse-alert", "/setup"].includes(path)) return null;
  const section = path === "/listen" ? "/chat" : path === "/meds" || path === "/pair" ? "/health"
    : path === "/walk" ? "/navigate" : path;
  return (
    <View accessibilityRole="tablist" style={[styles.tabs, { paddingBottom: Math.max(insets.bottom, 9) }]}>
      {tabs.map(([url, name, filled, outline]) => {
        const selected = url === section;
        const tint = selected ? colors.terra : colors.muted;
        return (
          <Pressable key={url} accessibilityRole="tab" accessibilityLabel={name}
            accessibilityState={{ selected }} onPress={() => {
              if (path === url) return;
              if (url === "/home") router.dismissTo("/home");
              else router.navigate(url);
            }}
            style={({ pressed }) => [styles.tab, pressed && { opacity: 0.62 }]}>
            <View style={[styles.tabIcon, selected && { backgroundColor: colors.terraFaintBg }]}>
              <Ionicons name={selected ? filled : outline} color={tint} size={23} />
            </View>
            <Text style={{ color: tint, fontFamily: font.bodyBold, fontSize: 13, textAlign: "center" }}>{name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font, Manrope_700Bold, Manrope_800ExtraBold, AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold,
  });
  const [booted, setBooted] = useState(false);
  const fallEnabled = useSyncExternalStore(subscribe, () => !!getState().profile.fallDetectionEnabled);
  useEffect(() => {
    loadState().then(() => {
      refreshMedicines();
      setBooted(true);
      if (Platform.OS !== "web") initAlarms().catch(() => {});
    });
    const timer = setInterval(refreshMedicines, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!booted) return;
    const detach = Platform.OS === "web" ? undefined : attachAlarmResponses((medId) =>
      router.push({ pathname: "/alarm", params: { medId } }));
    const offAlert = onHealthAlert((kind) =>
      router.push({ pathname: "/pulse-alert", params: { kind } }));
    return () => { detach?.(); offAlert(); };
  }, [booted]);

  useEffect(() => {
    if (!booted || !fallEnabled || Platform.OS === "web") return;
    startFallDetection(() => router.navigate("/fall"));
    return stopFallDetection;
  }, [booted, fallEnabled]);

  if ((!fontsLoaded && !fontError) || !booted) {
    return <View style={styles.loading}><ActivityIndicator color={colors.terra} size="large" /></View>;
  }

  return (
    <View style={styles.canvas}>
      <StatusBar style="dark" />
      <View style={styles.frame}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: "fade" }}>
          {/* Reuse a tool on repeat visits to keep drafts and limit backtracking. */}
          <Stack.Screen name="chat" dangerouslySingular />
          <Stack.Screen name="navigate" dangerouslySingular />
          <Stack.Screen name="health" dangerouslySingular />
          <Stack.Screen name="meds" dangerouslySingular />
          <Stack.Screen name="settings" dangerouslySingular />
          <Stack.Screen name="fall" options={{ gestureEnabled: false }} />
          <Stack.Screen name="alarm" options={{ gestureEnabled: false }} />
        </Stack>
        <TabBar />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  canvas: { flex: 1, backgroundColor: "#E8EBF5", alignItems: "center" },
  frame: { flex: 1, backgroundColor: colors.bg, width: "100%", maxWidth: 620 },
  tabs: {
    backgroundColor: colors.card, borderTopColor: colors.cardBorder, borderTopWidth: 1,
    flexDirection: "row", alignItems: "flex-start", paddingTop: 7, paddingHorizontal: 4,
  },
  tab: { flex: 1, minHeight: 50, gap: 2, alignItems: "center" },
  tabIcon: { width: 49, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 16 },
});
