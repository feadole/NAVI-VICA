import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View, ActivityIndicator, Platform, StyleSheet } from "react-native";
import { VoiceDock } from "../components/VoiceDock";
import { mountConversation } from "../lib/conversation";
import { mountSpeechActivation, mountScreenReader } from "../lib/speech";
import { initializeAuth, getAccount, subscribeAuth } from "../lib/auth";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFonts } from "expo-font";
import { Manrope_700Bold } from "@expo-google-fonts/manrope/700Bold";
import { Manrope_800ExtraBold } from "@expo-google-fonts/manrope/800ExtraBold";
import { AtkinsonHyperlegible_400Regular } from "@expo-google-fonts/atkinson-hyperlegible/400Regular";
import { AtkinsonHyperlegible_700Bold } from "@expo-google-fonts/atkinson-hyperlegible/700Bold";
import { colors } from "../theme";
import { loadState, getState, subscribe, refreshMedicines } from "../lib/store";
import { initAlarms, attachAlarmResponses } from "../lib/alarms";
import { onHealthAlert } from "../lib/health";
import { watchImpacts } from "../lib/motion";
import { startFallDetection, stopFallDetection } from "../lib/fall";

export const unstable_settings = { initialRouteName: "home" };

export default function RootLayout() {
  const embedded = Platform.OS === "web" && typeof document !== "undefined" && !!document.getElementById("vica-fonts");
  const [fontsLoaded, fontError] = useFonts(embedded ? {} : {
    ...Ionicons.font, Manrope_700Bold, Manrope_800ExtraBold, AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold,
  });
  const [booted, setBooted] = useState(false);
  const impacts = useSyncExternalStore(subscribe, () => !!getState().profile.impactAlerts);
  const fallEnabled = useSyncExternalStore(subscribe, () => !!getState().profile.fallDetectionEnabled);
  const [scope,setScope] = useState("");
  useEffect(mountSpeechActivation, []);
  useEffect(mountScreenReader, []);
  useEffect(() => {
    let current: string | undefined;
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    function switchAccount() {
      const account = getAccount();
      const id = account?.id ?? "guest";
      if (id === current) return;
      current = id;
      setBooted(false);
      void loadState(account).then(() => {
        if (!alive || id !== current) return;
        refreshMedicines();
        setScope(id);
        setBooted(true);
        if (Platform.OS !== "web") initAlarms().catch(() => {});
      });
    }
    void initializeAuth().then(() => {
      if (!alive) return;
      unsubscribe = subscribeAuth(switchAccount);
      switchAccount();
    });
    const timer = setInterval(refreshMedicines, 30000);
    return () => { alive = false; unsubscribe?.(); clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!booted) return;
    const reset = mountConversation();
    const detach = Platform.OS === "web" ? undefined : attachAlarmResponses((medId) =>
      router.push({ pathname: "/alarm", params: { medId } }));
    const offAlert = onHealthAlert((kind) =>
      router.push({ pathname: "/pulse-alert", params: { kind } }));
    return () => { detach?.(); offAlert(); reset(); };
  }, [booted, scope]);

  useEffect(() => {
    if (!booted || !fallEnabled || Platform.OS === "web") return;
    startFallDetection(() => router.navigate("/fall"));
    return stopFallDetection;
  }, [booted, fallEnabled]);

  useEffect(() => {
    if (booted && impacts) return watchImpacts();
  }, [booted, impacts, scope]);

  if ((Platform.OS !== "web" && !fontsLoaded && !fontError) || !booted) {
    return <View style={styles.loading}><ActivityIndicator color={colors.terraDeep} size="large" /></View>;
  }

  return (
    <View style={styles.canvas}>
      <StatusBar style="light" />
      <View key={scope} style={styles.frame}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: "fade" }}>
          {/* Reuse a tool on repeat visits to keep drafts and limit backtracking. */}
          <Stack.Screen name="chat" dangerouslySingular />
          <Stack.Screen name="read" dangerouslySingular />
          <Stack.Screen name="tools" dangerouslySingular />
          <Stack.Screen name="navigate" dangerouslySingular />
          <Stack.Screen name="health" dangerouslySingular />
          <Stack.Screen name="meds" dangerouslySingular />
          <Stack.Screen name="settings" dangerouslySingular />
          <Stack.Screen name="fall" options={{ gestureEnabled: false }} />
          <Stack.Screen name="alarm" options={{ gestureEnabled: false }} />
        </Stack>
        <VoiceDock />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  canvas: { flex: 1, backgroundColor: "#060B16", alignItems: "center" },
  frame: { flex: 1, backgroundColor: colors.bg, width: "100%", maxWidth: 620 },
});
