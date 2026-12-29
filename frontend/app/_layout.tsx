import React, { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Stack, router, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View, AppState, ActivityIndicator, Platform, StyleSheet, Text } from "react-native";
import { useWideWeb, WebNavigation } from "../components/WebNavigation";
import { VoiceDock } from "../components/VoiceDock";
import { mountConversation } from "../lib/conversation";
import { onSpeech, speak, mountSpeechActivation, mountScreenReader } from "../lib/speech";
import { initializeAuth, getAccount, subscribeAuth, signOut } from "../lib/auth";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFonts } from "expo-font";
import { Manrope_700Bold } from "@expo-google-fonts/manrope/700Bold";
import { Manrope_800ExtraBold } from "@expo-google-fonts/manrope/800ExtraBold";
import { AtkinsonHyperlegible_400Regular } from "@expo-google-fonts/atkinson-hyperlegible/400Regular";
import { AtkinsonHyperlegible_700Bold } from "@expo-google-fonts/atkinson-hyperlegible/700Bold";
import { colors, type } from "../theme";
import { resetTools } from "../lib/resetTools";
import { disconnectAccessory } from "../lib/accessory";
import { resetCameraInput } from "../lib/cameraInput";
import { signalDisplay } from "../lib/displaySignals";
import { PillButton } from "../components/ui";
import { loadState, lockProfile, getSaveWarning, getState, subscribe, refreshMedicines } from "../lib/store";
import { initAlarms, attachAlarmResponses } from "../lib/alarms";
import { onHealthAlert } from "../lib/health";
import { cue } from "../lib/haptics";
import { watchImpacts } from "../lib/motion";
import { startFallDetection, stopFallDetection } from "../lib/fall";



function CheckIns() {
  const path = usePathname();
  const at = useSyncExternalStore(subscribe, () => getState().profile.checkInAt);
  const announced = React.useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!at || announced.current === at) return;
    function check() {
      if (!at || Date.now() < at || announced.current === at || getState().profile.checkInAt !== at) return;
      if (AppState.currentState !== "active" || ["/sos", "/alarm", "/fall", "/pulse-alert", "/walk", "/account", "/setup"].includes(path)) return;
      announced.current = at;
      cue("warning");
      if (path !== "/safety") router.navigate("/safety");
      speak("It’s time to check in. Are you OK? Say I’m OK or open SOS.", {force:true});
    }
    const timer=setInterval(check,1000);
    const sub=AppState.addEventListener("change",check);
    check();
    return () => {clearInterval(timer);sub.remove();};
  }, [at,path]);
  return null;
}

export default function RootLayout() {
  const embedded = Platform.OS === "web" && typeof document !== "undefined" && !!document.getElementById("vica-fonts");
  const [fontsLoaded, fontError] = useFonts(embedded ? {} : {
    ...Ionicons.font, Manrope_700Bold, Manrope_800ExtraBold, AtkinsonHyperlegible_400Regular, AtkinsonHyperlegible_700Bold,
  });
  const [initialized,setInitialized] = useState(false);
  const account = useSyncExternalStore(subscribeAuth, getAccount);
  const [loaded,setLoaded] = useState<typeof account>(null);
  const [failed,setFailed] = useState(false);
  const [impact,setImpact] = useState("");
  const [retry,setRetry] = useState(0);
  const booted = !!account && account === loaded && initialized;
  const wide = useWideWeb() && booted;
  const scope = booted ? account.id : "";
  const impacts = useSyncExternalStore(subscribe, () => !!getState().profile.impactAlerts);
  const fallEnabled = useSyncExternalStore(subscribe, () => !!getState().profile.fallDetectionEnabled);
  const saveError = useSyncExternalStore(subscribe, getSaveWarning);
  useEffect(mountSpeechActivation, []);
  useEffect(mountScreenReader, []);
  useEffect(() => {
    let alive = true;
    void initializeAuth().then(() => { if (alive) setInitialized(true); });
    return () => { alive = false; };
  }, []);

  useLayoutEffect(() => {
    if (!initialized) return;
    let alive = true;
    setLoaded(null);
    setFailed(false);
    disconnectAccessory();
    resetCameraInput();
    resetTools();
    lockProfile();
    if (account) {
      void loadState(account).then(() => {
        if (!alive || getAccount() !== account) return;
        refreshMedicines();
        setLoaded(account);
        if (Platform.OS !== "web") void initAlarms().catch(() => {});
      }).catch(() => { if (alive) setFailed(true); });
    }
    return () => { alive = false; };
  }, [initialized, account, retry]);

  useEffect(() => {
    if (!booted) return;
    const reset = mountConversation();
    const offDisplay = onSpeech(event=>{
      if(!event.private && !event.control && event.text)signalDisplay("ready");
    });
    const hide=()=>{if(document.hidden)disconnectAccessory();};
    if(Platform.OS==="web"){
      document.addEventListener("visibilitychange",hide);
      window.addEventListener("pagehide",disconnectAccessory);
    }
    const timer = setInterval(refreshMedicines, 30000);
    const detach = Platform.OS === "web" ? undefined : attachAlarmResponses((medId) =>
      router.push({ pathname: "/alarm", params: { medId } }));
    const offAlert = onHealthAlert((kind) =>
      router.push({ pathname: "/pulse-alert", params: { kind } }));
    return () => {
      offDisplay();
      if(Platform.OS==="web"){
        document.removeEventListener("visibilitychange",hide);
        window.removeEventListener("pagehide",disconnectAccessory);
      }
      disconnectAccessory();
      clearInterval(timer); detach?.(); offAlert(); reset();
    };
  }, [booted, scope]);

  useEffect(() => {
    if (!booted || !fallEnabled || Platform.OS === "web") return;
    startFallDetection(() => router.navigate("/fall"));
    return stopFallDetection;
  }, [booted, fallEnabled, scope]);

  useEffect(() => {
    setImpact("");
    if (booted && impacts) return watchImpacts(setImpact);
  }, [booted, impacts, scope]);

  if ((Platform.OS !== "web" && !fontsLoaded && !fontError) || !initialized) {
    return <View style={styles.loading}><ActivityIndicator color={colors.terraDeep} size="large" /></View>;
  }

  if (account && failed) return (
    <View style={[styles.loading,{padding:24,gap:16}]}>
      <Text style={type.h3} accessibilityRole="alert">Couldn’t open this profile</Text>
      <Text style={type.body}>Your saved records haven’t been changed. Check device storage and try again.</Text>
      <PillButton label="Try again" onPress={()=>setRetry(n=>n+1)} />
      <PillButton label="Switch account" kind="soft" onPress={()=>void signOut(true).catch(()=>setRetry(n=>n+1))} />
    </View>
  );
  return (
    <View style={[styles.canvas,wide && styles.desktop]}>
      <StatusBar style="dark" />
      {wide && <WebNavigation/>}
      <View style={[styles.position,wide&&{alignItems:"center"}]}>
      <View style={[styles.frame, !booted && {maxWidth:"100%"}, wide && styles.wide]}>
        {!!impact && booted && <View style={{backgroundColor:colors.redFaint,padding:14,gap:10}}>
          <Text accessibilityRole="alert" style={[type.bodyBold,{color:colors.rose}]}>{impact}</Text>
          <PillButton label="Dismiss jolt alert" kind="soft" height={48} onPress={()=>setImpact("")}/>
        </View>}
        {booted && saveError && <Text accessibilityRole="alert" style={[type.bodyBold,{padding:12,color:colors.rose}]}>
          Changes couldn’t be saved. Check your device storage before switching accounts.
        </Text>}
        <Stack screenOptions={{ headerShown:false, contentStyle:{backgroundColor:colors.bg}, animation:"none" }}>
          <Stack.Protected guard={!booted}>
            <Stack.Screen name="index" />
          </Stack.Protected>
          <Stack.Protected guard={booted}>
            <Stack.Screen name="home" />
            <Stack.Screen name="account" dangerouslySingular />
            <Stack.Screen name="setup" dangerouslySingular />
            <Stack.Screen name="chat" dangerouslySingular />
            <Stack.Screen name="read" dangerouslySingular />
            <Stack.Screen name="tools" dangerouslySingular />
            <Stack.Screen name="care" dangerouslySingular />
            <Stack.Screen name="communication" dangerouslySingular />
            <Stack.Screen name="safety" dangerouslySingular />
            <Stack.Screen name="detect" dangerouslySingular />
            <Stack.Screen name="distance" dangerouslySingular />
            <Stack.Screen name="listen" dangerouslySingular />
            <Stack.Screen name="meds" dangerouslySingular />
            <Stack.Screen name="navigate" dangerouslySingular />
            <Stack.Screen name="services" dangerouslySingular />
            <Stack.Screen name="walk" dangerouslySingular />
            <Stack.Screen name="navi-b" dangerouslySingular />
            <Stack.Screen name="navi-bi" dangerouslySingular />
            <Stack.Screen name="settings" dangerouslySingular />
            <Stack.Screen name="sos" dangerouslySingular />
            <Stack.Screen name="health" dangerouslySingular />
            <Stack.Screen name="pair" dangerouslySingular />
            <Stack.Screen name="family" dangerouslySingular />
            <Stack.Screen name="alarm" options={{ gestureEnabled: false }} />
            <Stack.Screen name="fall" options={{ gestureEnabled: false }} />
            <Stack.Screen name="pulse-alert" options={{ gestureEnabled: false }} />
          </Stack.Protected>
        </Stack>
        {booted && <CheckIns key={"timer-"+scope}/>}
        {booted && <VoiceDock key={scope}/>}
      </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  canvas: { flex: 1, backgroundColor: colors.bg, alignItems: "center" },
  desktop:{flexDirection:"row",alignItems:"stretch",justifyContent:"center",backgroundColor:colors.bg},
  position:{flex:1,minWidth:0,width:"100%",alignItems:"center"},
  wide:{maxWidth:868,paddingHorizontal:28,paddingVertical:24},
  frame: { flex: 1, backgroundColor: colors.bg, width: "100%", maxWidth: 720 },
});
