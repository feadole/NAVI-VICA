import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator, AppState, Platform, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { Pressable } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { useIsFocused } from "@react-navigation/native";
import { router, useFocusEffect } from "expo-router";
import { CameraView } from "expo-camera";
import WebLens from "../components/WebLens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Card, ScreenHeader, SectionLabel } from "../components/ui";
import { colors, font, space, type } from "../theme";
import { canScan } from "../lib/ocr";
import { registerReader } from "../lib/reading";
import { useReadingScan } from "../lib/readingScan";
import { useReadingPlayback } from "../lib/readingPlayback";
import { useSpokenFeedback } from "../lib/speech";
import { getState } from "../lib/store";

type ButtonProps = {
  label: string; icon: React.ComponentProps<typeof Ionicons>["name"]; onPress: () => void;
  compact?: boolean; primary?: boolean; disabled?: boolean;
};

function Button({ label, icon, onPress, compact, primary, disabled }: ButtonProps) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
      accessibilityState={{ disabled }} onPress={onPress}
      style={({ pressed }) => [styles.button, compact && styles.compact, primary && styles.primary,
        (pressed || disabled) && { opacity: disabled ? .4 : .7 }]}>
      <Ionicons name={icon} color={primary ? colors.bg : colors.terraDeep} size={22} />
      {!compact && <Text style={[type.bodyBold, styles.buttonText, primary && styles.contrast]}>{label}</Text>}
    </Pressable>
  );
}

const processing = {
  permission: "Waiting for camera access…", picking: "Choose a photo", starting: "Starting camera…",
  capture: "Taking photo…", processing: "Looking for text…", idle: "", camera: "",
};

export default function ReadScreen() {
  const spoken = useSpokenFeedback();
  const focused = useIsFocused();
  const scroll = useRef<ScrollView>(null);
  const [reader, setReader] = useState(false);
  const [source, setSource] = useState<"text" | "photo">("text");
  const top = () => scroll.current?.scrollTo({ y: 0, animated: false });
  const audio = useReadingPlayback(() => { setReader(true); top(); });
  const scan = useReadingScan(text => {
    setSource("photo");
    audio.accept(text);
  }, audio.report);
  const { playing, finished, parts, index, speed } = audio;
  const scanning = scan.phase !== "idle";
  const cameraOn = scan.phase === "starting" || scan.phase === "camera" || scan.phase === "capture";
  const fontSize = Math.round(23 * getState().profile.textScale);

  function scanPage(options: { auto?: boolean; file?: boolean; image?: string } = {}) {
    audio.pause();
    audio.setMessage("");
    top();
    if (options.image) scan.fromCamera(options.image);
    else if (options.file) void scan.photo();
    else void scan.start(options.auto);
  }

  // Keep the same focus subscription while text and playback position change.
  const handle = useRef<Parameters<typeof registerReader>[0]>(() => {});
  handle.current = request => {
    if (request === "pause") {
      scan.close();
      audio.pause();
    } else if (request === "scan") {
      if (scan.phase === "camera") void scan.capture();
      else if (!scanning) scanPage({ auto: true });
    } else if (typeof request === "object") {
      scan.close();
      if ("image" in request) return scanPage(request);
      setSource("text");
      audio.accept(request.text);
    } else if (!scanning) {
      if (request === "slower" || request === "faster") audio.adjust(request === "slower" ? -.1 : .1);
      else if (request === "next" || request === "previous") audio.play(index + (request === "next" ? 1 : -1));
      else audio.play(request === "restart" || (finished && request === "play") ? 0 : index);
    }
  };

  const { pickerOpen } = scan;
  useFocusEffect(useCallback(() => {
    const off = registerReader(request => {
      // The global voice session pauses when a system picker covers this
      // activity. Preserve the picker only, never live capture or playback.
      if (request === "pause" && pickerOpen.current && AppState.currentState === "background") return;
      handle.current(request);
    });
    const sub = AppState.addEventListener("change", state => {
      // A system photo picker may temporarily bring Android to the background.
      if (state === "background" && !pickerOpen.current) handle.current("pause");
    });
    return () => { sub.remove(); handle.current("pause"); off(); };
  }, [pickerOpen]));

  const speedControl = (
    <View style={styles.row}>
      <Button compact icon="remove" label="Read slower" disabled={speed <= .5} onPress={() => audio.adjust(-.1)} />
      <Text style={[type.bodyBold, styles.center, styles.flex]}>Speed · {Math.round(speed * 100)}%</Text>
      <Button compact icon="add" label="Read faster" disabled={speed >= 1.5} onPress={() => audio.adjust(.1)} />
    </View>
  );

  const sources = canScan ? (
    <View style={styles.sources}>
      <Button label="Use camera" icon="camera" primary={!reader} onPress={() => scanPage()} />
      <Button label="From photos" icon="images-outline" onPress={() => scanPage({ file: true })} />
    </View>
  ) : null;
  const hint = !canScan
    ? "Photo reading is unavailable here. You can type or paste text."
    : Platform.OS === "android" ? "Scans Latin text on this phone. The first scan may need a model download."
    : Platform.OS === "ios" ? "Scans on this device using Apple Vision. Supported languages vary."
    : "Your photo stays on this device. Scanning downloads recognition and language files.";

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <ScreenHeader title="Read text" onBack={() => router.canGoBack() ? router.back() : router.replace("/home")} />
      <ScrollView ref={scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets>
        {!!audio.message && <Text accessibilityRole="alert" style={[type.body, { color: colors.rose }]}>{audio.message}</Text>}
        {scanning ? (
          <>
            {cameraOn && focused && <View style={styles.camera}>
              {Platform.OS==="web" ?
                <WebLens ref={scan.lens} zoom={1} onReady={scan.ready} onError={scan.mountError}/> :
                <CameraView ref={scan.camera} facing="back" autofocus="on" style={StyleSheet.absoluteFill}
                  onCameraReady={scan.ready} onMountError={()=>scan.mountError()} />}
              <View pointerEvents="none" style={styles.frame} />
              {scan.countdown > 0 && <Text style={styles.count}>{scan.countdown}</Text>}
            </View>}
            {scan.phase === "camera" ? <>
              <Text style={[type.bodyBold, styles.center]}>Fit the whole page inside the frame and hold still.</Text>
              <Button label={spoken?"Scan and read":"Scan text"} primary icon="scan" onPress={scan.capture} />
            </> : (
              <Card style={styles.progress}>
                <ActivityIndicator color={colors.terraDeep} size="large" />
                <Text style={[type.bodyBold, styles.center]} accessibilityLiveRegion="polite">{processing[scan.phase]}</Text>
              </Card>
            )}
            <Button label="Cancel" icon="close" onPress={scan.close} />
          </>
        ) : reader && parts.length ? (
          <>
            <Card style={styles.panel}>
              <SectionLabel>{(finished ? "Finished" : playing ? "Reading" : spoken ? "Paused" : "Text") + " · " + (index + 1) + " of " + parts.length}</SectionLabel>
              <View style={styles.track}><View style={[styles.fill, { width: `${(index + 1) * 100 / parts.length}%` }]} /></View>
              <Text selectable style={[styles.passage, { fontSize, lineHeight: Math.round(fontSize * 1.4) }]}>{parts[index]}</Text>
              <View style={styles.row}>
                <Button compact label="Previous part" icon="play-skip-back" disabled={index === 0}
                  onPress={() => spoken || playing ? audio.play(index - 1) : audio.show(index - 1)} />
                <Button primary label={playing ? "Pause" : finished ? "Replay" : spoken ? "Resume" : "Read aloud"}
                  icon={playing ? "pause" : finished ? "refresh" : "play"}
                  onPress={() => playing ? audio.pause() : audio.play(finished ? 0 : index)} />
                <Button compact label="Next part" icon="play-skip-forward" disabled={index === parts.length - 1}
                  onPress={() => spoken || playing ? audio.play(index + 1) : audio.show(index + 1)} />
              </View>
              {speedControl}
              <Text style={[type.sub, styles.center]}>Use the arrows to change parts or choose the full text below.</Text>
            </Card>
            <Button label="View or edit full text" icon="document-text-outline"
              onPress={() => { audio.pause(); setReader(false); top(); }} />
            {source === "photo" && <Text style={type.sub}>Scans can miss words and numbers. Check important details against the original.</Text>}
            {sources}
          </>
        ) : (
          <>
            {canScan && <Card style={styles.panel}>
              <View style={styles.row}>
                <View style={styles.chip}><Ionicons name="scan-outline" size={28} color={colors.terraDeep} /></View>
                <View style={styles.flex}>
                  <Text style={type.h3}>Scan a page</Text>
                  <Text style={type.sub}>Choose a photo, use the camera or say “Read this”.</Text>
                </View>
              </View>
              {sources}
              <Text style={type.sub}>{hint}</Text>
            </Card>}
            {!canScan && <Text style={type.body}>{hint}</Text>}
            <Card style={styles.panel}>
              <View style={styles.row}>
                <Text style={[type.h3, styles.flex]}>Your text</Text>
                {!!audio.text && <Button compact label="Clear text" icon="trash-outline" onPress={() => audio.edit("")} />}
              </View>
              <TextInput multiline value={audio.text} accessibilityLabel="Text to read"
                onChangeText={text => { setSource("text"); audio.edit(text); }}
                placeholder="Type or paste text here…" placeholderTextColor={colors.muted}
                textAlignVertical="top" style={styles.field} />
              {speedControl}
              <Button primary={!spoken} label="View large text" disabled={!parts.length} icon="text-outline" onPress={() => audio.show(0)} />
              <Button primary={spoken} label="Read aloud" disabled={!parts.length} icon="volume-high" onPress={() => audio.play(0)} />
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: space.screen, paddingTop: 8, paddingBottom: 28, gap: 14 },
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  panel: { padding: 16, gap: 14 },
  chip: { width: 48, height: 48, alignItems: "center", justifyContent: "center", backgroundColor: colors.terraFaintBg, borderRadius: 16 },
  sources: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  contrast: { color: colors.bg },
  center: { textAlign: "center" },
  button: { minHeight: 52, flexDirection: "row", flexGrow: 1, flexShrink: 1, alignItems: "center",
    justifyContent: "center", borderRadius: 16, padding: 10, backgroundColor: colors.terraFaintBg, gap: 6 },
  primary: { backgroundColor: colors.cyan },
  buttonText: { textAlign: "center", flexShrink: 1, color: colors.terraDeep },
  compact: { flexGrow: 0, flexShrink: 0, minHeight: 48, width: 48 },
  field: { ...type.body, fontSize: 18, backgroundColor: colors.bg, padding: 14, borderWidth: 1,
    borderColor: colors.fieldBorder, minHeight: 126, maxHeight: 245, borderRadius: 16 },
  passage: { fontFamily: font.body, color: colors.ink, minHeight: 112 },
  track: { backgroundColor: colors.terraSoft, height: 6, borderRadius: 4, overflow: "hidden" },
  fill: { backgroundColor: colors.cyan, height: 6, borderRadius: 4 },
  progress: { paddingVertical: 46, gap: 14 },
  camera: { height: 310, backgroundColor: colors.lockBg, borderRadius: 20, overflow: "hidden", justifyContent: "center", alignItems: "center" },
  frame: { position: "absolute", inset: 25, borderRadius: 10, borderColor: colors.cyan, borderWidth: 3 },
  count: { color: colors.white, backgroundColor: colors.lockBg, textAlign: "center", fontSize: 36,
    fontFamily: font.heading, minWidth: 62, borderRadius: 30, padding: 6 },
});
