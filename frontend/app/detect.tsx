import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { Camera, CameraView } from "expo-camera";
import { deleteAsync } from "expo-file-system/legacy";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, font, radius, space, type } from "../theme";
import { Card, IconChip, PillButton, ScreenHeader } from "../components/ui";
import { analyzeScene, backendConfigured } from "../lib/api";
import { speak } from "../lib/speech";
import { getState, setState } from "../lib/store";
import { registerCamera, careProfiles, describeObjects, isCareProfile, type CareProfile, type CameraCommand } from "../lib/cameraVoice";

const web = Platform.OS === "web";
const canDescribe = !web && backendConfigured();
const unavailable = "Camera unavailable. Close other camera apps, check permissions and try again.";
const readyHint = "Camera ready. Say zoom in, zoom out, or stop camera. Say read this to scan text.";
const descriptionHint = canDescribe
  ? "A description sends one photo and your care priority to the analysis server. Tap Send photo to describe if you agree. For printed text, say read this."
  : "Photo descriptions need the mobile app and a connected analysis server. To scan printed text, say read this.";

export default function DetectScreen() {
  const focused = useIsFocused();
  const camera = useRef<CameraView>(null);
  const session = useRef(0);
  const [phase, setPhase] = useState<"off" | "asking" | "starting" | "live">("off");
  const [settings, setSettings] = useState(false);
  const [torch, setTorch] = useState(false);
  const [level, setLevel] = useState(0);
  const [profile, setProfile] = useState<CareProfile>(() => {
    const saved = getState().profile.careProfile;
    return isCareProfile(saved) ? saved : "vision";
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const live = phase === "live";
  const running = live || phase === "starting";
  const cameraId = session.current;
  const command = useRef<(action: CameraCommand) => void>(() => {});

  const close = useCallback((error = "") => {
    session.current++;
    setPhase("off");
    setTorch(false);
    setLevel(0);
    setBusy(false);
    setMessage(error);
    if (error) speak(error, { force: true });
  }, []);

  useFocusEffect(useCallback(() => {
    setSettings(false);
    const off = registerCamera(action => command.current(action));
    const sub = AppState.addEventListener("change", state => {
      if (state === "background") close();
    });
    return () => { off(); sub.remove(); close(); };
  }, [close]));

  useEffect(() => {
    if (phase !== "starting") return;
    const id = setTimeout(() => {
      if (cameraId === session.current) close(unavailable);
    }, 12000);
    return () => clearTimeout(id);
  }, [phase, close, cameraId]);

  async function start() {
    if (AppState.currentState !== "active") return;
    const id = ++session.current;
    setPhase("asking");
    setMessage("");
    setSettings(false);
    try {
      const permission = await Camera.requestCameraPermissionsAsync();
      if (id !== session.current) return;
      if (!permission.granted) {
        setSettings(!web && !permission.canAskAgain);
        close(web
          ? "Allow camera access in your browser’s site settings, or open the mobile app on your phone."
          : "Allow camera access for NAVI-VICA in your phone settings, then try again.");
        return;
      }
      setPhase("starting");
    } catch { if (id === session.current) close(unavailable); }
  }

  function feedback(text: string) {
    setMessage(text);
    speak(text, { force: true });
  }

  command.current = action => {
    if (isCareProfile(action)) {
      if (busy) return feedback("Please wait for the current photo, then choose a priority.");
      setProfile(action);
      setState(s => ({ profile: { ...s.profile, careProfile: action } }));
      const selected = careProfiles[action];
      const hint = canDescribe ? selected.detail : "Saved for photo descriptions on a connected mobile app.";
      const line = selected.name + " priority. " + hint;
      setMessage(line);
      speak(line, { private: true, force: true });
    } else if (action === "profiles") {
      feedback("Say mobility mode, vision mode, cognitive mode, or health mode.");
    } else if (action === "stop") {
      close();
      setSettings(false);
      feedback("Camera off.");
    } else if (action === "describe") {
      feedback((canDescribe && !live ? "Say start camera first. " : "") + descriptionHint);
    } else if (action === "start") {
      if (phase === "off") void start();
      else feedback(live ? readyHint : "Starting the camera.");
    } else if (!live) {
      feedback(phase === "off" ? "Say start camera first." : "The camera is starting.");
    } else if (action === "in" || action === "out" || action === "reset") {
      const zoom = action === "reset" ? 0 : Math.min(10, Math.max(0, level + (action === "in" ? 1 : -1)));
      setLevel(zoom);
      feedback("Zoom level " + zoom + " of 10.");
    } else if (web) {
      feedback("The flashlight needs the mobile app and a supported phone.");
    } else {
      const enabled = action === "toggle" ? !torch : action === "on";
      setTorch(enabled);
      feedback(enabled ? "Flashlight on if supported." : "Flashlight off.");
    }
  };

  async function describe() {
    if (!live || !camera.current || !canDescribe || busy) return;
    const id = session.current;
    setBusy(true);
    setMessage("");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const photo = await camera.current.takePictureAsync({ base64: true, quality: 0.5 });
      if (photo?.uri) void deleteAsync(photo.uri, { idempotent: true }).catch(() => {});
      if (id !== session.current) return;
      if (!photo?.base64) throw new Error("Missing image");
      const scene = await Promise.race([
        analyzeScene(photo.base64, profile, 0.5),
        new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 20000); }),
      ]);
      if (id !== session.current) return;
      const text = describeObjects(scene, profile);
      setMessage(text);
      speak(text, { private: true, force: true });
    } catch {
      if (id !== session.current) return;
      const error = "Couldn’t describe this photo. Try again in better light.";
      setMessage(error);
      speak(error);
    } finally {
      clearTimeout(timer);
      if (id === session.current) setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <ScreenHeader title="Look around" onBack={() => router.canGoBack() ? router.back() : router.replace("/home")} />
      <ScrollView contentContainerStyle={styles.content}>
        {running && focused ? (
          <View style={styles.preview}>
            <CameraView
              ref={camera} facing="back" autofocus="on" enableTorch={!web && torch}
              zoom={web ? 0 : level / 10}
              style={[StyleSheet.absoluteFill, web && { transform: [{ scale: 1 + level * 0.3 }] }]}
              onCameraReady={() => {
                if (cameraId !== session.current || phase !== "starting") return;
                setPhase("live");
                feedback(readyHint);
              }}
              onMountError={() => { if (cameraId === session.current) close(unavailable); }}
            />
            {live ? (
              <View style={styles.overlay}>
                <Text style={styles.badge}>Live</Text>
                {!web && (
                  <Pressable accessibilityRole="switch" accessibilityLabel="Flashlight"
                    accessibilityState={{ checked: torch }} onPress={() => command.current("toggle")}
                    style={[styles.control, { backgroundColor: torch ? colors.amberSoft : colors.card }]}>
                    <Ionicons name={torch ? "flash" : "flash-off-outline"} color={colors.ink} size={24} />
                  </Pressable>
                )}
              </View>
            ) : <ActivityIndicator size="large" color={colors.white} style={styles.spinner} />}
          </View>
        ) : (
          <View style={styles.intro}>
            <IconChip size={76} bg={colors.greenSoft}>
              <Ionicons name="scan-outline" size={40} color={colors.greenDeep} />
            </IconChip>
            <Text style={[type.h2, styles.light]}>Camera magnifier</Text>
            <Text style={[type.body, styles.light]}>Say “Start camera”, then “Zoom in” or “Zoom out”. Live zoom keeps images on this device.</Text>
            <Text style={[type.bodyBold, styles.link]}>Say “Read this” to scan text aloud.</Text>
          </View>
        )}
        {live && (
          <Card style={styles.zoom}>
            {([-1, 1] as const).map(step => {
              const disabled = level + step < 0 || level + step > 10;
              return (
                <React.Fragment key={step}>
                  {step === 1 && (
                    <Pressable accessibilityRole="button" accessibilityLabel={`Zoom level ${level} of 10. Reset zoom`}
                      style={styles.reset} onPress={() => command.current("reset")}>
                      <Text style={type.bodyBold}>Zoom · {level}/10</Text>
                      <Text style={styles.link}>Reset</Text>
                    </Pressable>
                  )}
                  <Pressable accessibilityRole="button" accessibilityLabel={step === 1 ? "Zoom in" : "Zoom out"}
                    accessibilityState={{ disabled }} disabled={disabled}
                    onPress={() => command.current(step === 1 ? "in" : "out")}
                    style={[styles.control, disabled && { backgroundColor: colors.terraSoft }]}>
                    <Ionicons name={step === 1 ? "add" : "remove"} size={28} color={disabled ? colors.terraDeep : colors.white} />
                  </Pressable>
                </React.Fragment>
              );
            })}
          </Card>
        )}
        {running ? (
          <PillButton label="Stop camera" kind="outline" onPress={() => command.current("stop")} />
        ) : phase === "asking" ? (
          <PillButton label="Cancel" kind="outline" onPress={() => close()} />
        ) : (
          <PillButton label="Start camera" onPress={start} icon={<Ionicons name="camera-outline" color={colors.white} size={24} />} />
        )}
        {settings && (
          <PillButton label="Open phone settings" kind="soft"
            onPress={() => Linking.openSettings().catch(() => setMessage("Open camera permissions in your phone settings."))} />
        )}
        {!!message && <Text accessibilityLiveRegion="polite" style={type.body}>{message}</Text>}
        <Card style={styles.info}>
          <Text style={type.h3} accessibilityRole="header">Care priority</Text>
          <Text style={type.sub}>For photo descriptions. Say “Mobility mode” or “List profiles”.</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Care priority" style={styles.choices}>
            {(Object.keys(careProfiles) as CareProfile[]).map(key => {
              const active = profile === key;
              const item = careProfiles[key];
              return (
                <Pressable key={key} accessibilityRole="radio" accessibilityLabel={item.name}
                  accessibilityHint={item.detail} accessibilityState={{ checked: active, disabled: busy }}
                  disabled={busy} onPress={() => command.current(key)}
                  style={[styles.choice, active && styles.chosen]}>
                  <Ionicons name={active ? "checkmark-circle" : "ellipse-outline"} color={active ? colors.cyan : colors.muted} size={20} />
                  <Text style={[type.bodyBold, { flexShrink: 1, color: active ? colors.cyan : colors.ink }]}>{item.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={type.body}>{careProfiles[profile].detail}</Text>
        </Card>
        {canDescribe ? (
          <Card style={styles.info}>
            <Text style={type.bodyBold}>Describe a photo</Text>
            <Text style={type.body}>This sends one photo and your selected priority to the analysis server and may send it to Gemini. The server stores results.</Text>
            {live && !busy && <PillButton label="Send photo to describe" onPress={describe} />}
            {busy && <ActivityIndicator accessibilityLabel="Describing photo" color={colors.terraDeep} />}
          </Card>
        ) : (
          <Text style={type.body}>{descriptionHint}</Text>
        )}
        <Text style={type.sub}>Check important labels separately. Do not rely on camera results for walking or crossing streets.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.screen, paddingTop: 6, paddingBottom: 28, gap: 14, maxWidth: 620, width: "100%", alignSelf: "center" },
  preview: { aspectRatio: 1, overflow: "hidden", backgroundColor: colors.lockBg, borderRadius: radius.tile },
  intro: {
    minHeight: 295, backgroundColor: colors.card, borderRadius: radius.tile,
    borderColor: colors.cardBorder, borderWidth: 1,
    padding: 22, gap: 14, justifyContent: "center", alignItems: "center",
  },
  light: { color: colors.white, textAlign: "center" },
  overlay: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", padding: 14 },
  badge: { fontFamily: font.bodyBold, color: colors.white, backgroundColor: "#151B3BCD", paddingVertical: 6, paddingHorizontal: 14, borderRadius: 16 },
  spinner: { flex: 1 },
  control: { backgroundColor: colors.terra, width: 52, height: 52, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  zoom: { flexDirection: "row", alignItems: "center", padding: 12, gap: 8 },
  reset: { alignItems: "center", flex: 1, minHeight: 48, justifyContent: "center" },
  link: { fontFamily: font.bodyBold, color: colors.terraDeep, fontSize: 15 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 52, padding: 10, flexDirection: "row", alignItems: "center", gap: 6,
    flexBasis: "46%", flexGrow: 1, backgroundColor: colors.bg, borderRadius: 14,
    borderWidth: 1, borderColor: colors.fieldBorder },
  chosen: { borderColor: colors.cyan, backgroundColor: colors.terraFaintBg },
  info: { padding: 16, gap: 10 },
});
