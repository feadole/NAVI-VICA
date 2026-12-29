import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, AppState, Linking, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions,
} from "react-native";
import { Pressable } from "../components/Pressable";
import { Disclosure } from "../components/Disclosure";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { Camera, CameraView } from "expo-camera";
import { deleteAsync } from "expo-file-system/legacy";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, font, radius, type } from "../theme";
import { Card, PillButton } from "../components/ui";
import { SceneIllustration } from "../components/SceneIllustration";
import WebLens, { type Lens } from "../components/WebLens";
import { analyzeScene, backendConfigured } from "../lib/api";
import { speak, stop, isSpeaking } from "../lib/speech";
import { detectLocal, nativeDetectionAvailable } from "../lib/scene";
import { queuePhoto, queueScan } from "../lib/reading";
import { getState, setState } from "../lib/store";
import { confirmedObjects, registerCamera, careProfiles, sceneReport, isCareProfile, type CareProfile, type CameraCommand } from "../lib/cameraVoice";

const web = Platform.OS === "web";
const local = web || nativeDetectionAvailable;
const canSend = !local && backendConfigured();
const unavailable = "Camera unavailable. Close other camera apps, check permissions and try again.";
const nativeHint = canSend
  ? "To describe this scene, review the photo sharing notice and tap Send photo to describe."
  : "For object descriptions, open the web preview. You can still zoom or say read this.";
const cameraHint = local ? "Try “Detect a chair” or “Read this”." : "Say “Zoom in” or “Read this”.";

export default function DetectScreen() {
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const [profilesOpen, setProfilesOpen] = useState(false);
  const camera = useRef<CameraView>(null);
  const aspect = useRef(0);
  const lens = useRef<Lens>(null);
  const session = useRef(0);
  const work = useRef<AbortController | null>(null);
  const first = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const quiet = useRef(false);
  const last = useRef("");
  const lastKey = useRef("");
  const target = useRef("");
  const offerUpdates = useRef(true);
  const narrating = useRef(false);
  const [phase, setPhase] = useState<"off" | "asking" | "starting" | "live">("off");
  const [settings, setSettings] = useState(false);
  const [torch, setTorch] = useState(false);
  const [level, setLevel] = useState(0);
  const [profile, setProfile] = useState<CareProfile>(() => {
    const saved = getState().profile.careProfile;
    return isCareProfile(saved) ? saved : "vision";
  });
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");
  const [continuous, setContinuous] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const busy = !!progress;
  const live = phase === "live";
  const running = live || phase === "starting";
  const cameraId = session.current;
  const command = useRef<(action: CameraCommand, target?: string) => void>(() => {});
  const nextScan = useRef<(automatic: boolean) => void>(() => {});
  const scale = 1 + level * .3;
  const cameraHeight = Math.max(152, Math.min(415, width * .96, height - 520));

  const cancel = useCallback(() => {
    clearTimeout(first.current);
    work.current?.abort();
    work.current = null;
    setProgress("");
  }, []);
  const feedback = useCallback((text: string, intentional = false) => {
    setMessage(text);
    setAudioFailed(false);
    const done = () => { narrating.current = false; };
    speak(text, {
      intentional, force: true, private: true, onDone: done, onStopped: done,
      onError: () => { done(); setAudioFailed(true); },
    });
    narrating.current = isSpeaking();
  }, []);
  const close = useCallback((error = "") => {
    session.current++;
    cancel();
    if (narrating.current) stop();
    last.current = "";
    lastKey.current = "";
    target.current = "";
    setProfilesOpen(false);
    setContinuous(false);
    setPhase("off");
    setTorch(false);
    setLevel(0);
    setMessage("");
    setAudioFailed(false);
    if (error) feedback(error);
  }, [cancel, feedback]);

  useFocusEffect(useCallback(() => {
    setSettings(false);
    const off = registerCamera((action, name) => command.current(action, name));
    const sub = AppState.addEventListener("change", state => {
      if (state === "background") close();
    });
    return () => { off(); sub.remove(); close(); };
  }, [close]));

  useEffect(() => {
    if (phase !== "starting") return;
    const id = setTimeout(() => {
      if (cameraId === session.current) close(unavailable);
    }, web ? 45000 : 12000);
    return () => clearTimeout(id);
  }, [phase, close, cameraId]);

  useEffect(() => {
    if (!live || !continuous || busy) return;
    const timer = setInterval(() => {
      if (!isSpeaking()) nextScan.current(true);
    }, 2500);
    return () => clearInterval(timer);
  }, [live, continuous, busy]);

  async function start() {
    if (AppState.currentState !== "active") return;
    const id = ++session.current;
    quiet.current = false;
    offerUpdates.current = true;
    setProfilesOpen(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
    setMessage("");
    setSettings(false);
    if (web) { setPhase("starting"); return; }
    setPhase("asking");
    try {
      const permission = await Camera.requestCameraPermissionsAsync();
      if (id !== session.current) return;
      if (!permission.granted) {
        setSettings(!permission.canAskAgain);
        close("Allow camera access for NAVI-VICA in your phone settings, then try again.");
        return;
      }
      setPhase("starting");
    } catch { if (id === session.current) close(unavailable); }
  }

  function ready() {
    if (cameraId !== session.current || phase !== "starting") return;
    setPhase("live");
    if (quiet.current) return;
    if (!local) { feedback("Camera ready. " + cameraHint + " " + nativeHint); return; }
    feedback("Stay still for a moment, and hold the camera steady.");
    first.current = setTimeout(() => {
      if (cameraId === session.current) nextScan.current(false);
    }, 1100);
  }

  async function frame() {
    if (web && lens.current) return lens.current.frame();
    const photo = await camera.current?.takePictureAsync({ base64: true, quality: .92 });
    if (photo?.uri) void deleteAsync(photo.uri, { idempotent: true }).catch(() => {});
    if (!photo?.base64) throw new Error("No camera image. Try again.");
    return "data:image/jpeg;base64," + photo.base64;
  }

  async function read() {
    if (!live) {
      close();
      queueScan();
      router.navigate("/read");
      return;
    }
    cancel();
    setContinuous(false);
    const token = work.current = new AbortController();
    setProgress("Capturing text…");
    try {
      const image = await frame();
      if (token.signal.aborted) return;
      if (!queuePhoto(image)) throw new Error();
      close();
      router.navigate("/read");
    } catch {
      if (token.signal.aborted) return;
      cancel();
      feedback("I couldn’t capture this view. Hold still and tap Read text again.");
    }
  }

  async function describe(automatic = false) {
    if (!live || work.current || (!local && !canSend)) return;
    clearTimeout(first.current);
    const token = work.current = new AbortController();
    const progressForScan = (text: string) => { if (!token.signal.aborted) setProgress(text); };
    const requested = target.current;
    progressForScan(requested ? "Looking for " + requested + "…" : "Looking for objects…");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const image = await frame();
      if (token.signal.aborted) return;
      let scene;
      if (local) {
        const detect = (photo: string) => detectLocal(photo,token.signal,progressForScan,aspect.current);
        let before = await detect(image);
        if (token.signal.aborted) return;
        progressForScan("Checking a second view…");
        const nextFrame = async () => {
          if (token.signal.aborted) throw new Error("Stopped");
          const picture = await frame();
          if (token.signal.aborted) throw new Error("Stopped");
          return detect(picture);
        };
        // Loading the model can take seconds. Never announce a result based
        // solely on a picture from before setup or while the user was turning.
        const after = await nextFrame();
        let detections = confirmedObjects(before,after);
        const wanted = (d: { class_name: string }) => !requested || d.class_name === requested;
        if (!detections.some(wanted) && after.some(d => wanted(d) && d.confidence >= .5)) {
          before = after;
          detections = confirmedObjects(before,await nextFrame());
        }
        scene = { detections };
      } else {
        scene = await Promise.race([
          analyzeScene(image.slice(image.indexOf(",") + 1), profile, .5),
          new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 20000); }),
        ]);
      }
      if (token.signal.aborted) return;
      const report = sceneReport(scene, profile, requested);
      if (!automatic || report.key !== lastKey.current) {
        const offer = local && !continuous && offerUpdates.current ? " Say “Keep describing” for updates." : "";
        offerUpdates.current = false;
        lastKey.current = report.key;
        last.current = report.text;
        feedback(report.text + offer);
      } else setMessage(last.current);
    } catch (e) {
      if (token.signal.aborted) return;
      setContinuous(false);
      feedback(local && e instanceof Error ? e.message : "I couldn’t describe this photo. Try again.");
    } finally {
      clearTimeout(timer);
      if (work.current === token) { work.current = null; setProgress(""); }
    }
  }
  nextScan.current = (automatic: boolean) => { void describe(automatic); };

  command.current = (action, name) => {
    if (action === "quiet") {
      quiet.current = true;
      cancel();
      setContinuous(false);
    } else if (isCareProfile(action)) {
      if (busy) return feedback("Please wait for this photo before changing priority.");
      setProfile(action);
      last.current = "";
      lastKey.current = "";
      setState(s => ({ profile: { ...s.profile, careProfile: action } }));
      feedback(careProfiles[action].name + " priority. " + careProfiles[action].detail);
    } else if (action === "profiles") {
      setProfilesOpen(true);
      feedback("Say mobility mode, vision mode, cognitive mode, or health mode.");
    } else if (action === "stop") {
      close();
      setSettings(false);
      feedback("Camera off.");
    } else if (action === "read") {
      void read();
    } else if (action === "repeat") {
      feedback(last.current || message || cameraHint);
    } else if (action === "pause") {
      setContinuous(false);
      cancel();
      feedback("Descriptions paused.");
    } else if (action === "auto" && local) {
      quiet.current = false;
      setContinuous(true);
      if (phase === "off") void start();
      else feedback("I’ll describe changes every few seconds.");
    } else if (action === "start" || action === "describe" || action === "auto") {
      quiet.current = false;
      if (name !== undefined && name !== target.current) {
        if (local) cancel();
        target.current = name;
        last.current = "";
        lastKey.current = "";
      }
      if (phase === "off") void start();
      else if (!live) feedback("Starting the camera.");
      else if (!local) feedback(nativeHint);
      else if (work.current) feedback(progress);
      else void describe();
    } else if (!live) {
      feedback(phase === "off" ? "Say start camera first." : "The camera is starting.");
    } else if (action === "in" || action === "out" || action === "reset") {
      const zoom = action === "reset" ? 0 : Math.min(10, Math.max(0, level + (action === "in" ? 1 : -1)));
      if (local) cancel();
      setLevel(zoom);
      last.current = "";
      lastKey.current = "";
      feedback(web ? "Zoom " + (1 + zoom * .3).toFixed(1) + " times." : "Zoom level " + zoom + " of 10.");
    } else if (web) {
      feedback("The flashlight needs the mobile app and a supported phone.");
    } else {
      const enabled = action === "toggle" ? !torch : action === "on";
      setTorch(enabled);
      feedback(enabled ? "Flashlight on if supported." : "Flashlight off.");
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.back}
          onPress={() => router.canGoBack() ? router.back() : router.replace("/home")}>
          <Ionicons name="arrow-back" size={24} color={colors.cyan} />
        </Pressable>
        <Text accessibilityRole="header" style={[type.h3, {flex:1, fontSize: width < 370 ? 19 : 23}]}>Look around</Text>
        {phase !== "off" && (
          <Pressable accessibilityRole="button" onPress={() => command.current("stop")} style={styles.stop}>
            <Ionicons name="stop" size={16} color={colors.rose} />
            <Text style={styles.stopLabel}>Stop camera</Text>
          </Pressable>
        )}
      </View>
      <ScrollView ref={scroll} contentContainerStyle={styles.content}>
        {running && focused ? (
          <View style={[styles.preview, {height:cameraHeight}]} onLayout={({nativeEvent:{layout}})=>{ aspect.current = layout.width/layout.height; }}>
            {web ? (
              <WebLens ref={lens} zoom={scale} onReady={ready}
                onError={text => { if (cameraId === session.current) close(text); }} />
            ) : (
              <CameraView ref={camera} facing="back" autofocus="on" enableTorch={torch}
                zoom={level / 10} style={StyleSheet.absoluteFill}
                onCameraReady={ready} onMountError={() => { if (cameraId === session.current) close(unavailable); }} />
            )}
            {live ? <>
              <View style={styles.overlay}>
                <View style={styles.badge}>
                  <View style={styles.dot} />
                  <Text style={styles.badgeLabel}>Live</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Measure distance" style={styles.measure}
                  onPress={()=>{close();router.navigate("/distance");}}>
                  <Ionicons name="resize-outline" color={colors.white} size={20} />
                  <Text style={styles.badgeLabel}>Distance</Text>
                </Pressable>
                {!web && (
                  <Pressable accessibilityRole="switch" accessibilityLabel="Flashlight"
                    accessibilityState={{ checked: torch }} onPress={() => command.current("toggle")}
                    style={[styles.control, { backgroundColor: torch ? colors.amberSoft : colors.card }]}>
                    <Ionicons name={torch ? "flash" : "flash-off-outline"} color={colors.ink} size={24} />
                  </Pressable>
                )}
              </View>
              <View style={styles.zoom}>
                {([-1, 1] as const).map(step => {
                  const disabled = level + step < 0 || level + step > 10;
                  return (
                    <React.Fragment key={step}>
                      {step === 1 && (
                        <Pressable accessibilityRole="button" accessibilityLabel={`Zoom level ${level} of 10. Reset zoom`}
                          style={styles.reset} onPress={() => command.current("reset")}>
                          <Text style={[type.bodyBold,{color:colors.white}]}>{web ? scale.toFixed(1) + "×" : level + "/10"}</Text>
                        </Pressable>
                      )}
                      <Pressable accessibilityRole="button" accessibilityLabel={step === 1 ? "Zoom in" : "Zoom out"}
                        accessibilityState={{ disabled }} disabled={disabled}
                        onPress={() => command.current(step === 1 ? "in" : "out")}
                        style={styles.control}>
                        <Ionicons name={step === 1 ? "add" : "remove"} size={26} color={disabled ? "#ADC0D5" : colors.white} />
                      </Pressable>
                    </React.Fragment>
                  );
                })}
              </View>
            </> : (
              <View style={styles.starting}>
                <ActivityIndicator size="large" color={colors.cyan} />
                <Text style={type.bodyBold}>Waiting for camera…</Text>
              </View>
            )}
          </View>
        ) : (
          <Card style={styles.intro}>
            {message ? (
              <View style={{alignSelf:"stretch", gap:4}}>
                <Text style={type.label}>VICA</Text>
                <Text accessibilityLiveRegion="polite" style={type.body}>{message}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Listen to camera reply" style={styles.listen}
                  onPress={() => feedback(message,true)}>
                  <Ionicons name="volume-high" size={19} color={colors.cyan} />
                  <Text style={styles.link}>Listen</Text>
                </Pressable>
              </View>
            ) : <>
            <SceneIllustration />
            <Text style={[type.h3, styles.center]}>{local ? "What’s in front of me?" : "See up close"}</Text>
            <Text style={[type.body, styles.center]}>{local
              ? "Stay still and point the camera. I can name familiar objects and say where they appear in the picture."
              : "Say “Zoom in” for a closer look or “Read this” to hear printed words."}</Text>
            </>}
            {phase === "asking" ? <ActivityIndicator size="large" color={colors.cyan} /> : (
              <Pressable accessibilityRole="button" onPress={start} style={[styles.action, styles.primary, {alignSelf:"stretch",flex:0}]}>
                <Ionicons name="camera" color={colors.bg} size={24} />
                <Text style={[type.button,{color:colors.bg}]}>Start camera</Text>
              </Pressable>
            )}
            {local && <Text style={[type.sub, styles.center]}>Images stay on your device. The first scan downloads about {web ? 20 : 9} MB.</Text>}
          </Card>
        )}
        {live && !!target.current && (
          <View style={styles.row}>
            <Text style={[type.bodyBold, {flex:1}]}>Looking for {target.current}</Text>
            <Pressable accessibilityRole="button" onPress={() => command.current("describe", "")} style={styles.listen}>
              <Text style={styles.link}>All objects</Text>
            </Pressable>
          </View>
        )}
        {live && (
          <View style={styles.row}>
            {local && (
              <Pressable accessibilityRole="button" onPress={() => busy ? command.current("pause") : command.current("describe")}
                style={[styles.action, styles.primary]}>
                <Ionicons name={busy ? "close" : "scan-outline"} color={colors.bg} size={22} />
                <Text style={[type.bodyBold,{color:colors.bg,flexShrink:1}]}>{busy ? "Cancel scan" : "Describe"}</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" onPress={() => command.current("read")} style={styles.action}>
              <Ionicons name="book-outline" color={colors.cyan} size={22} />
              <Text style={type.bodyBold}>Read text</Text>
            </Pressable>
          </View>
        )}
        {!running && phase !== "asking" && <PillButton label="Measure distance" height={50} kind="soft"
          icon={<Ionicons name="resize-outline" color={colors.cyan} size={22} />} onPress={()=>router.navigate("/distance")}/>}
        {settings && (
          <PillButton label="Open phone settings" kind="soft"
            onPress={() => Linking.openSettings().catch(() => setMessage("Open camera permissions in your phone settings."))} />
        )}
        {live && (
          <Card style={styles.reply}>
            <View style={styles.row}>
              <View style={styles.identity}>
                {busy ? <ActivityIndicator color={colors.cyan} /> : <Ionicons name="pulse" color={colors.cyan} size={24} />}
                <Text style={type.label}>VICA</Text>
              </View>
              {!!message && !busy && (
                <Pressable accessibilityRole="button" accessibilityLabel="Listen to camera reply" style={styles.listen}
                  onPress={() => feedback(message,true)}>
                  <Ionicons name="volume-high" size={19} color={colors.cyan} />
                  <Text style={styles.link}>Listen</Text>
                </Pressable>
              )}
            </View>
            <Text accessibilityLiveRegion="polite" style={type.body}>
              {continuous && last.current && busy ? last.current : progress || message || cameraHint}
            </Text>
            {audioFailed && !busy && <Text style={type.sub}>Audio didn’t start. Check the volume and tap Listen.</Text>}
          </Card>
        )}
        {local && live && (
          <Pressable accessibilityRole="switch" accessibilityLabel="Keep describing" aria-checked={continuous} accessibilityState={{checked:continuous}}
            accessibilityHint="Checks the picture every few seconds and announces changes."
            style={styles.auto} onPress={() => command.current(continuous ? "pause" : "auto")}>
            <Text style={type.bodyBold}>Keep describing</Text>
            <View style={[styles.track, continuous && {backgroundColor:colors.cyan,alignItems:"flex-end"}]}>
              <View style={[styles.thumb,continuous && {backgroundColor:colors.bg}]} />
            </View>
          </Pressable>
        )}
        {live && <Text style={[type.body, styles.hint]}>{cameraHint}</Text>}
        {!local && (canSend ? (
          <Card style={styles.info}>
            <Text style={type.bodyBold}>Describe a photo</Text>
            <Text style={type.body}>This sends one photo and your selected priority to the analysis server and may send it to Gemini. The server stores results.</Text>
            {live && !busy && <PillButton label="Send photo to describe" onPress={() => void describe()} />}
          </Card>
        ) : <Text style={type.body}>{nativeHint}</Text>)}
        <Text style={type.sub}>I can miss hazards or misread labels. Don’t use the camera to decide where to walk or when to cross.</Text>
        <Disclosure title="Care priority" icon="options-outline" value={careProfiles[profile].name}
          open={profilesOpen} onToggle={() => setProfilesOpen(open => !open)} scroll={scroll}>
          <Text style={type.sub}>For photo descriptions. Say “Mobility mode” or “List profiles”.</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Care priority" style={styles.choices}>
            {(Object.keys(careProfiles) as CareProfile[]).map(key => {
              const active = profile === key;
              const item = careProfiles[key];
              return (
                <Pressable key={key} accessibilityRole="radio" accessibilityLabel={item.name}
                  accessibilityHint={item.detail} aria-checked={active} accessibilityState={{ checked: active, disabled: busy }}
                  disabled={busy} onPress={() => command.current(key)}
                  style={[styles.choice, active && styles.chosen]}>
                  <Ionicons name={active ? "checkmark-circle" : "ellipse-outline"} color={active ? colors.cyan : colors.muted} size={20} />
                  <Text style={[type.bodyBold, { flexShrink: 1, color: active ? colors.cyan : colors.ink }]}>{item.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={type.body}>{careProfiles[profile].detail}</Text>
        </Disclosure>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection:"row", gap:9, alignItems:"center", paddingHorizontal:15, paddingVertical:9 },
  back: { width:44,height:44,borderRadius:23,backgroundColor:colors.terraFaintBg,alignItems:"center",justifyContent:"center" },
  stop: { flexDirection:"row", gap:4, alignItems:"center", backgroundColor:colors.redFaint, borderRadius:22, minHeight:44, paddingHorizontal:11 },
  stopLabel: { fontFamily:font.bodyBold, color:colors.rose, fontSize:15 },
  content: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 28, gap: 10, maxWidth: 620, width: "100%", alignSelf: "center" },
  preview: { overflow: "hidden", backgroundColor: colors.card, borderRadius: radius.tile },
  intro: { padding:18, alignItems:"center", gap:12 },
  center: { textAlign:"center" },
  overlay: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", padding:12 },
  measure: { flexDirection:"row", gap:6, backgroundColor:"#091022EF", alignItems:"center", paddingHorizontal:13, minHeight:44, borderRadius:22, marginLeft:"auto",marginRight:4 },
  badge: { flexDirection:"row", alignItems:"center", gap:7, backgroundColor:"#091022DB", paddingVertical:6, paddingHorizontal:12, borderRadius:18 },
  dot: { width:8, height:8, borderRadius:4, backgroundColor:"#43D8BD" },
  badgeLabel: { fontFamily:font.bodyBold, fontSize:15,color:colors.white },
  starting: { flex:1,alignItems:"center",justifyContent:"center",gap:10 },
  control: { width:50,height:46,borderRadius:22,alignItems:"center",justifyContent:"center" },
  zoom: { position:"absolute", bottom:10, alignSelf:"center", flexDirection:"row", alignItems:"center",
    backgroundColor:"#091022E8", borderRadius:26, borderColor:"#FFFFFF6B", borderWidth:1 },
  reset: { alignItems:"center", minWidth:56, minHeight:46, justifyContent:"center" },
  row: { flexDirection:"row", alignItems:"center", gap:10, justifyContent:"space-between" },
  action: { flex:1, minHeight:52, paddingHorizontal:9, paddingVertical:8, borderRadius:17, gap:8, flexDirection:"row",
    alignItems:"center",justifyContent:"center",backgroundColor:colors.terraFaintBg, borderColor:"#236278",borderWidth:1 },
  primary: { backgroundColor:colors.cyan,borderColor:colors.cyan },
  reply: { paddingHorizontal:16, paddingBottom:12, paddingTop:1 },
  identity: { minHeight:40, flexDirection:"row", gap:7, alignItems:"center" },
  listen: { flexDirection:"row",gap:6,alignItems:"center",minHeight:44, paddingHorizontal:6 },
  link: { fontFamily:font.bodyBold, color:colors.cyan, fontSize:16 },
  auto: { minHeight:46, flexDirection:"row", alignItems:"center", justifyContent:"space-between", paddingHorizontal:6 },
  track: { width:52, height:31, padding:4, backgroundColor:colors.fieldBorder, borderRadius:16 },
  thumb: { width:23, height:23,borderRadius:12, backgroundColor:colors.white },
  hint: { color:colors.muted },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 52, padding: 10, flexDirection: "row", alignItems: "center", gap: 6,
    flexBasis: "46%", flexGrow: 1, backgroundColor: colors.bg, borderRadius: 14,
    borderWidth: 1, borderColor: colors.fieldBorder },
  chosen: { borderColor: colors.cyan, backgroundColor: colors.terraFaintBg },
  info: { padding: 16, gap: 10 },
});
