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
import { speak, stop } from "../lib/speech";

const web = Platform.OS === "web";
const canDescribe = !web && backendConfigured();
const unavailable = "Camera unavailable. Close other camera apps, check permissions and try again.";

// The API can also return movement instructions. A single image cannot
// establish a safe route, so give object locations within the frame only.
function describeObjects(scene: Awaited<ReturnType<typeof analyzeScene>>) {
  if (!scene?.detections) return "Scene analysis is unavailable. You can still use the magnifier.";
  const labels = scene.detections.filter(d => d.confidence >= 0.5).slice(0, 6)
    .map(d => `${d.class_name} in the ${d.position} of the image`);
  return labels.length
    ? "I may see " + labels.join(", ") + ". I can miss hazards."
    : "I couldn't identify objects in that photo. There may still be obstacles.";
}

export default function DetectScreen() {
  const focused = useIsFocused();
  const camera = useRef<CameraView>(null);
  const session = useRef(0);
  const [phase, setPhase] = useState<"off" | "asking" | "starting" | "live">("off");
  const [settings, setSettings] = useState(false);
  const [torch, setTorch] = useState(false);
  const [level, setLevel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const live = phase === "live";
  const running = live || phase === "starting";

  const close = useCallback((error = "") => {
    session.current++;
    setPhase("off");
    setTorch(false);
    setLevel(0);
    setBusy(false);
    setMessage(error);
    stop();
    if (error) speak(error);
  }, []);

  useFocusEffect(useCallback(() => {
    setSettings(false);
    const sub = AppState.addEventListener("change", state => {
      if (state === "background") close();
    });
    return () => { sub.remove(); close(); };
  }, [close]));

  useEffect(() => {
    if (phase !== "starting") return;
    const id = setTimeout(() => close(unavailable), 12000);
    return () => clearTimeout(id);
  }, [phase, close]);

  async function start() {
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
        analyzeScene(photo.base64, "general", 0.5),
        new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 20000); }),
      ]);
      if (id !== session.current) return;
      const text = describeObjects(scene);
      setMessage(text);
      speak(text);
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
              onCameraReady={() => setPhase(current => current === "starting" ? "live" : current)} onMountError={() => close(unavailable)}
            />
            {live ? (
              <View style={styles.overlay}>
                <Text style={styles.badge}>Live</Text>
                {!web && (
                  <Pressable accessibilityRole="switch" accessibilityLabel="Flashlight"
                    accessibilityState={{ checked: torch }} onPress={() => setTorch(t => !t)}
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
            <Text style={[type.body, styles.light]}>Bring small print and objects closer. Live zoom works on this device without uploading images.</Text>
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
                      style={styles.reset} onPress={() => setLevel(0)}>
                      <Text style={type.bodyBold}>Zoom · {level}/10</Text>
                      <Text style={styles.link}>Reset</Text>
                    </Pressable>
                  )}
                  <Pressable accessibilityRole="button" accessibilityLabel={step === 1 ? "Zoom in" : "Zoom out"}
                    accessibilityState={{ disabled }} disabled={disabled}
                    onPress={() => setLevel(n => Math.max(0, Math.min(10, n + step)))}
                    style={[styles.control, disabled && { backgroundColor: colors.terraSoft }]}>
                    <Ionicons name={step === 1 ? "add" : "remove"} size={28} color={disabled ? colors.terraDeep : colors.white} />
                  </Pressable>
                </React.Fragment>
              );
            })}
          </Card>
        )}
        {running ? (
          <PillButton label="Stop camera" kind="outline" onPress={() => close()} />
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
        {canDescribe ? (
          <Card style={styles.info}>
            <Text style={type.bodyBold}>Describe a photo</Text>
            <Text style={type.body}>This sends one photo to the analysis server and may send it to Gemini. The server stores results.</Text>
            {live && !busy && <PillButton label="Send photo to describe" onPress={describe} />}
            {busy && <ActivityIndicator accessibilityLabel="Describing photo" color={colors.terra} />}
          </Card>
        ) : (
          <Text style={type.body}>{web
            ? "This preview supports digital zoom. Use the mobile app for flashlight controls and optional photo descriptions."
            : "Photo descriptions are unavailable in this build. You can still zoom in and use the flashlight on supported phones."}</Text>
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
    minHeight: 295, backgroundColor: colors.ink, borderRadius: radius.tile,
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
  info: { padding: 16, gap: 10 },
});
