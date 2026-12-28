import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Keyboard, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { DepthCamera, depthAvailable, type DepthReading } from "../components/DepthCamera";
import { Card, PillButton, ScreenHeader } from "../components/ui";
import { beginWebDepth, webDepthSupported } from "../lib/xrDepth";
import { distanceWords, fresh, makeSurfaceTracker, registerDistance, validStep, type Surface } from "../lib/distance";
import { getState, setState, subscribe } from "../lib/store";
import { isSpeaking, speak, stop } from "../lib/speech";
import { cue } from "../lib/haptics";
import { colors, type } from "../theme";

const native = depthAvailable();
const web = Platform.OS === "web";
const unavailable = web
  ? "This browser can’t measure depth. On iPhone, distance needs the installed LiDAR build on a supported device. I won’t estimate steps from a photo."
  : "This build or phone doesn’t have a supported depth sensor. I can describe objects without a distance.";
const waiting = "Hold still. Aim the center of the camera at one surface.";
const lost = "No reliable distance. Hold still and check your surroundings.";

export default function DistanceScreen() {
  const [capable,setCapable] = useState<boolean | undefined>(web ? undefined : native);
  const [active,setActive] = useState(false);
  const [point,setPoint] = useState<Surface>();
  const [message,setMessage] = useState("");
  const savedStep = useSyncExternalStore(subscribe,()=>getState().profile.stepLengthCm);
  const [cm,setCm] = useState(String(savedStep ?? ""));
  useEffect(()=>{setCm(String(savedStep ?? ""));},[savedStep]);
  const [calibration,setCalibration] = useState("");
  const latest = useRef<Surface | undefined>(undefined);
  const generation = useRef(0);
  const paused = useRef(false);
  const requestSpoken = useRef(false);
  const running = useRef(false);
  const tracker = useRef(makeSurfaceTracker());
  const closeWeb = useRef<(() => void) | undefined>(undefined);
  const last = useRef({ meters:0, at:0, near:false });
  const talking = useRef(false);
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const command = useRef<(action:string)=>void>(()=>{});
  const session = generation.current;

  function say(line: string) {
    const done = () => { talking.current = false; };
    speak(line, { force:true, private:true, onStopped:done, onError:done, onDone:done });
    talking.current = isSpeaking();
  }
  const reset = useCallback(() => {
    generation.current++;
    running.current = false;
    clearTimeout(expiry.current);
    const release = closeWeb.current;
    closeWeb.current = undefined;
    release?.();
    if (talking.current) stop();
    latest.current = undefined;
    last.current = { meters:0, at:0, near:false };
    tracker.current = makeSurfaceTracker();
    setPoint(undefined);
    setActive(false);
  }, []);

  useEffect(() => {
    if (!web) return;
    let mounted = true;
    void webDepthSupported().then(ok => { if (mounted) setCapable(ok); }).catch(() => { if (mounted) setCapable(false); });
    return () => { mounted = false; };
  }, []);
  useFocusEffect(useCallback(() => {
    requestSpoken.current = false;
    paused.current = false;
    const unregister = registerDistance(key=>command.current(key));
    // A user entering through a button must hear the compatibility result
    // even if navigation started while a previous utterance was finishing.
    const timer = setTimeout(() => {
      if (!requestSpoken.current && !running.current && !native && !paused.current) {
        const id = generation.current;
        void webDepthSupported().then(ok=>{
          if (id !== generation.current || requestSpoken.current || running.current || paused.current) return;
          say(ok ? "Tap Start measuring to allow depth access." : unavailable);
        });
      }
    },1200);
    const sub = AppState.addEventListener("change",state=>{
      if (state === "background") { reset(); setMessage("Measurement stopped."); }
    });
    return () => { clearTimeout(timer); unregister(); sub.remove(); reset(); };
  },[reset]));

  function receive(id: number, reading: DepthReading) {
    if (id !== generation.current || !running.current) return;
    if (["denied","unavailable","interrupted"].includes(reading.status)) {
      const why = reading.status === "denied" ? "Camera permission is off. Check permissions and try again." :
        reading.status === "interrupted" ? "Depth tracking stopped. Try again." : unavailable;
      reset();
      setMessage(why);
      say(why);
      return;
    }
    const now = Date.now();
    const sample = tracker.current(reading,now);
    const previous = latest.current;
    latest.current = sample;
    setPoint(sample);
    clearTimeout(expiry.current);
    if (!sample) {
      if (previous) {
        if (talking.current) stop();
        setMessage(lost);
        if (!paused.current && !isSpeaking()) say("Distance lost.");
        last.current.meters = 0;
      }
      return;
    }
    expiry.current = setTimeout(()=>receive(id,{status:"uncertain",timestampMs:Date.now()}),Math.max(1,sample.timestampMs + 751 - now));
    const near = sample.meters <= 1;
    const urgent = near && !last.current.near;
    if (urgent) cue("warning");
    if (paused.current || (!urgent && (isSpeaking() || (last.current.meters && (
      Math.abs(sample.meters-last.current.meters)<.25 || now-last.current.at<4000
    ))))) return;
    last.current = { meters:sample.meters, at:now, near };
    say(distanceWords(sample,getState().profile.stepLengthCm,now));
  }

  function begin(gesture: boolean) {
    requestSpoken.current = true;
    paused.current = false;
    if (running.current) { say(distanceWords(latest.current,getState().profile.stepLengthCm,Date.now())); return; }
    if (capable === false) { say(unavailable); return; }
    if (web && !gesture) {
      void webDepthSupported().then(ok=>{
        if (generation.current === session && !running.current) say(ok ? "Tap Start measuring to allow depth access." : unavailable);
      });
      return;
    }
    const id = ++generation.current;
    running.current = true;
    setMessage(waiting);
    setActive(true);
    if (web) {
      closeWeb.current = beginWebDepth(r=>receive(id,r),()=>{
        if (id === generation.current) { reset(); setMessage("Measurement stopped."); say("Measurement stopped."); }
      });
    } else say(waiting);
  }
  command.current = action => {
    requestSpoken.current = true;
    if (action === "quiet") {
      paused.current = true;
    } else if (action === "stop") {
      reset();
      setMessage("Measurement stopped.");
      say("Measurement stopped.");
    } else if (action === "read") say(running.current
      ? distanceWords(latest.current,getState().profile.stepLengthCm,Date.now())
      : capable ? "Say measure distance to start." : unavailable);
    else begin(false);
  };
  function save() {
    requestSpoken.current = true;
    Keyboard.dismiss();
    const value = Number(cm);
    const valid = validStep(value);
    const response = valid ? "Step length saved. " + value + " centimeters." : "Enter a whole number between 10 and 150 centimeters.";
    if (valid) setState(s=>({profile:{ ...s.profile,stepLengthCm:value }}));
    setCalibration(response);
    say(response);
  }
  const measured = fresh(point,Date.now()) ? point : undefined;
  return <SafeAreaView style={styles.page} edges={["top","left","right"]}>
    <ScreenHeader title="Distance" onBack={()=>router.canGoBack()?router.back():router.replace("/home")}
      right={active && <PillButton label="Stop" height={44} kind="red" onPress={()=>command.current("stop")}/>}/>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      {active && native && <DepthCamera style={styles.camera} onReading={reading=>receive(session,reading)}/>}
      <Card style={styles.card}>
        <View style={styles.label}><Ionicons name="scan-outline" size={24} color={colors.cyan} />
          <Text style={type.label}>{active ? "Center of view" : "Depth sensor"}</Text></View>
        <Text style={type.h2} accessibilityRole="header">{measured ? measured.meters.toFixed(1)+" m" :
          active ? "Hold still" : capable == null ? "Checking support…" : capable ? "Measure a surface" : "Depth unavailable"}</Text>
        <Text style={type.body}>{measured ? distanceWords(measured,getState().profile.stepLengthCm,Date.now()) :
          message || (capable === false ? unavailable : "Stay in place. The center dot measures one surface from the phone.")}</Text>
        {active ? <PillButton kind="soft" label="Read distance" onPress={()=>command.current("read")}/> :
          capable ? <PillButton label="Start measuring" onPress={()=>begin(true)}/> :
          capable === false && <PillButton label="Look around" onPress={()=>router.navigate("/detect")}/>}
      </Card>
      <Text style={type.body}>This reading can miss edges, glass, drop-offs and objects outside the center. It cannot confirm a safe path.</Text>
      {!active && <Card style={styles.card}>
        <Text style={type.h3}>Your step length</Text>
        <Text style={type.body}>Use your own measured step length to hear a comparison. Say “My step length is” followed by the number and “centimeters”.</Text>
        <Text style={type.bodyBold}>Centimeters per step</Text>
        <TextInput value={cm} onChangeText={value=>{setCm(value);setCalibration("");}} style={styles.input}
          maxLength={3} accessibilityLabel="Step length in centimeters" keyboardType="number-pad" onSubmitEditing={save}/>
        <PillButton label="Save step length" kind="soft" onPress={save}/>
        {validStep(savedStep) && <PillButton label="Use meters only" kind="outline" onPress={()=>{
          setState(s=>({profile:{...s.profile,stepLengthCm:undefined}}));
          setCm("");setCalibration("Meters only.");say("Meters only.");
        }}/>}
        {!!calibration && <Text accessibilityLiveRegion="polite" style={type.body}>{calibration}</Text>}
      </Card>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page:{flex:1,backgroundColor:colors.bg},
  content:{paddingHorizontal:16,gap:14,paddingBottom:30,paddingTop:6},
  card:{padding:17,gap:12},
  label:{flexDirection:"row",alignItems:"center",gap:10},
  camera:{height:216,borderRadius:22},
  input:{...type.body,minHeight:52,backgroundColor:colors.bg,borderWidth:1,borderColor:colors.fieldBorder,borderRadius:14,paddingHorizontal:14},
});
