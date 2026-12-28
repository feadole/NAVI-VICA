import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator, BackHandler, Keyboard, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "../components/Pressable";
import { askingDistance, choiceIndex, guidanceSummary, range, routeDistance, sayDistance, startsGuidance } from "../lib/guidance";
import { currentPosition, useGuidanceCommands, useWalkingGuide } from "../lib/guidanceSession";
import { Card, Row, ScreenHeader, PillButton, SectionLabel } from "../components/ui";
import { RouteTrace } from "../components/RouteTrace";
import { colors, font, space, type } from "../theme";
import { directionsBetween, takeWalkRequest } from "../lib/directions";
import { findPlaces, getWalk, type Place, type Walk } from "../lib/walking";
import { speak as say, stop } from "../lib/speech";

const speak = (text: string) => say(text, {force:true, private:true});

const distance = (meters: number) => meters < 1000 ? Math.round(meters) + " m" : (meters / 1000).toFixed(1) + " km";
const startPrompt = "Where will you start? Say use my location, or start at followed by an address. Online map providers will receive both places.";
const guidanceNote = "Keep this screen open. GPS can be inaccurate. Check crossings and obstacles yourself.";
const mapGap = (origin: Place, target: Place, walk: Walk) => {
  const offsetStart = range(origin, walk.path[0]);
  const offsetEnd = range(target, walk.path[walk.path.length - 1]);
  return [
    offsetStart > 15 ? "The mapped route starts about " + sayDistance(offsetStart) + " from the chosen start." : "",
    offsetEnd > 15 ? "The mapped route ends about " + sayDistance(offsetEnd) + " from the destination pin." : "",
  ].filter(Boolean).join(" ");
};
const coords = (place: Place) => place.lat + "," + place.lon;
type Stage = "start" | "origins" | "places" | "route";

export default function WalkScreen() {
  const [request] = useState(takeWalkRequest);
  const { session, start, pause, end } = useWalkingGuide();
  const [stage, setStage] = useState<Stage>("start");
  const [replanning, setReplanning] = useState(false);
  const priorPlaces = useRef<Place[]>([]);
  const [input, setInput] = useState("");
  const [origin, setOrigin] = useState<Place>();
  const [target, setTarget] = useState<Place>();
  const [places, setPlaces] = useState<Place[]>([]);
  const [walk, setWalk] = useState<Walk>();
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const scroll = useRef<ScrollView>(null);
  const current = useRef<AbortController | null>(null);
  const retry = useRef<(() => void) | null>(null);

  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setBusy("");
    stop();
  }, []);
  useFocusEffect(useCallback(() => {
    if (request && !current.current && stage === "start") speak(startPrompt);
  }, [request, stage]));
  useFocusEffect(useCallback(() => cancel, [cancel]));

  function report(message: string) {
    setError(message);
    speak(message);
  }

  const show = useCallback((next: Stage) => {
    retry.current = null;
    setStage(next);
    setError("");
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, []);

  const back = useCallback(() => {
    cancel();
    if (stage === "route") {
      end(false);
      setTarget(undefined);
      speak("Back to destinations. Say repeat to hear the choices.");
      return show("places");
    }
    if (stage !== "start") return show("start");
    if (replanning) {
      setReplanning(false);
      setPlaces(priorPlaces.current);
      speak("Back to the route preview. Guidance is off.");
      return show("route");
    }
    if (router.canGoBack()) router.back();
    else router.replace("/navigate");
  }, [cancel, end, show, stage, replanning]);

  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!current.current && stage === "start" && !replanning) return false;
      if (current.current) cancel();
      else back();
      return true;
    });
    return () => sub.remove();
  }, [back, cancel, stage, replanning]));

  async function run(label: string, task: (signal: AbortSignal) => Promise<void>) {
    if (current.current) return;
    Keyboard.dismiss();
    retry.current = () => { void run(label, task); };
    const controller = new AbortController();
    current.current = controller;
    setBusy(label);
    speak(label);
    setError("");
    const timer = setTimeout(() => {
      if (current.current !== controller) return;
      cancel();
      report("That took too long. Try again or open a map app from Navigate.");
    }, 22000);
    try {
      await task(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) {
        report(e instanceof Error && !/failed to fetch|network request failed/i.test(e.message)
          ? e.message : "Couldn’t get directions. Check your connection or try a map app.");
      }
    } finally {
      clearTimeout(timer);
      if (current.current === controller) {
        current.current = null;
        setBusy("");
      }
    }
  }

  function readPlaces(results: Place[], start?: Place) {
    const list = results.map((p, i) => {
      const hint = p.address.split(",").slice(0, 2).join(",");
      const meters = start ? ", about " + sayDistance(range(start, p)) + " in a straight line" : "";
      return (i + 1) + ". " + p.name + (hint ? ", " + hint : "") + meters;
    });
    speak(list.join(". ") + ". Say choose and the number, or repeat for the list.");
  }

  async function search(text: string, signal: AbortSignal, start?: Place) {
    const results = await findPlaces(text, start, signal);
    if (signal.aborted) return;
    if (!results.length) {
      report("No matches found. Try a full street name and city or choose another place.");
      return;
    }
    if (!replanning) setOrigin(start);
    setPlaces(results);
    readPlaces(results, start);
    show(start ? "places" : "origins");
  }

  function replan() {
    // Choosing to replan stops the watch and asks separately for a new start.
    // A live position is never silently forwarded to the routing service.
    end(false);
    priorPlaces.current = places;
    setReplanning(true);
    setInput("");
    show("start");
  }

  async function plan(from: Place, to: Place, signal: AbortSignal) {
    const route = await getWalk(from, to, signal);
    if (signal.aborted) return;
    setOrigin(from);
    setTarget(to);
    if (replanning) setPlaces([to]);
    setReplanning(false);
    setWalk(route);
    setIndex(0);
    show("route");
    const gap = mapGap(from, to, route);
    speak("To " + to.name + ", about " + sayDistance(route.distance) + ". " + (gap ? gap + " " : "") +
      "Say first step for a preview or start guidance for live GPS. " + guidanceNote);
  }

  async function fromHere(place: Place, signal: AbortSignal) {
    if (replanning && target) return plan(place, target, signal);
    return search(request!.destination, signal, place);
  }

  function locate() {
    void run("Finding your location…", async signal => {
      const fix = await currentPosition(signal);
      if (signal.aborted) return;
      if (fix.coords.accuracy == null || !(fix.coords.accuracy > 0 && fix.coords.accuracy <= 50) ||
          !(Math.abs(Date.now() - fix.timestamp) <= 15000)) {
        throw new Error("Couldn’t get a close enough location. Enter your starting point instead.");
      }
      setBusy(replanning ? "Planning your walk…" : "Finding destinations…");
      await fromHere({
        name: "My location", address: "", lat: fix.coords.latitude, lon: fix.coords.longitude,
      }, signal);
    });
  }

  function choose(place: Place) {
    if (stage === "origins") {
      void run(replanning ? "Planning your walk…" : "Finding destinations…", signal => fromHere(place, signal));
    } else if (origin) {
      void run("Planning your walk…", signal => plan(origin, place, signal));
    }
  }

  function changeStep(next: number, readAloud = false) {
    if (!walk) return;
    const selected = walk.steps[next];
    if (!selected) {
      speak(next < 0 ? "This is the first step." : "That’s the last step. Say start guidance to follow with GPS.");
      return;
    }
    setIndex(next);
    say("Preview. Step " + (next + 1) + ". " + selected.instruction + (selected.distance > 0
      ? ". This stretch is " + sayDistance(selected.distance) + "." : "."),
      {force:true, private:true, intentional:readAloud});
  }

  const step = walk?.steps[index];
  const gap = walk && target && origin ? mapGap(origin, target, walk) : "";

  function handoff(voice = false) {
    if (!origin || !target || !request) return;
    pause(false);
    const url = directionsBetween(request.provider, coords(origin), coords(target));
    speak("Opening " + request.provider + ". Live guidance is off.");
    // Speech events do not count as user gestures for browser popup rules.
    if (voice && Platform.OS === "web") { window.location.assign(url); return; }
    Linking.openURL(url).catch(() => report("Couldn’t open the map app. Try another provider in Navigate."));
  }
  const title = stage === "start" ? "Plan a walk" : stage === "route" ? "Walking route"
    : stage === "origins" ? "Choose a start" : "Choose a place";
  const findStart = () => input.trim()
    ? void run("Finding starting points…", signal => search(input.trim(), signal))
    : report("Enter a starting point, including the town or city.");

  function follow() {
    if (!walk || session?.active) return;
    scroll.current?.scrollTo({ y: 0 });
    start(walk);
  }

  useGuidanceCommands(text => {
    if (!request) return false;
    if (/^(?:back|go back)$/i.test(text)) { back(); return true; }
    const repeat = /^(?:repeat|read again|repeat that|say that again|repeat step|repeat directions|what can i say)$/i.test(text);
    if (error && retry.current && /^(?:retry|try again|search again)$/i.test(text)) {
      retry.current();
    } else if (current.current) {
      if (/^(?:cancel|cancel search|stop navigation)$/i.test(text)) { cancel(); speak("Search cancelled."); }
      else if (repeat) speak(busy);
      else return false;
    } else if (stage === "start") {
      const at = text.match(/^(?:start (?:at|from)|starting (?:point|at)|from) (.+)$/i);
      if (/^(?:use my (?:current )?location|use gps|start here|from here)$/i.test(text)) locate();
      else if (at) {
        setInput(at[1]);
        void run("Finding starting points…", signal => search(at[1], signal));
      } else if (repeat || startsGuidance(text) || askingDistance(text)) speak(startPrompt);
      else return false;
    } else if (stage === "origins" || stage === "places") {
      const chosen = choiceIndex(text);
      if (repeat || startsGuidance(text) || askingDistance(text)) readPlaces(places, stage === "places" ? origin : undefined);
      else if (/^(?:change (?:the )?start(?:ing point)?|start over)$/i.test(text)) show("start");
      else if (chosen < 0) return false;
      else if (places[chosen]) choose(places[chosen]);
      else speak("There are " + places.length + " choices. Say repeat for the list.");
    } else if (walk) {
      const next = /^(?:next|next step|next turn|what(?:’s|'s| is) next)$/i.test(text);
      if (/^open (?:the )?maps?(?: app)?$/i.test(text) || text.toLowerCase() === "open " + request.provider.toLowerCase()) {
        handoff(true);
      } else if (startsGuidance(text) || (session && /^(?:resume|continue)$/i.test(text))) {
        if (session?.active) speak(session.message);
        else follow();
      } else if (/^(?:reroute|replan|plan again|change starting point)$/i.test(text)) replan();
      else if (session && /^pause(?: guidance| navigation| walking)?$/i.test(text)) {
        if (session.active) pause();
        else speak(session.message);
      } else if (/^(?:stop|cancel|end) (?:guidance|navigation|walking|the walk|the route)$/i.test(text) || (session && /^stop$/i.test(text))) {
        if (session) end();
        else back();
      } else if (session && (repeat || next || askingDistance(text) || /^gps accuracy$/i.test(text))) {
        speak(guidanceSummary(session));
      } else if (!session && askingDistance(text)) {
        speak("The planned walk is about " + sayDistance(walk.distance) + ". " + (gap ? gap + " " : "") + "Say start guidance to follow your progress with GPS.");
      } else if (!session && /^(?:first step|start preview|preview directions|read directions)$/i.test(text)) {
        changeStep(0);
      } else if (!session && (next || repeat || /^read (?:the )?step(?: aloud)?$/i.test(text))) {
        changeStep(next ? index + 1 : index);
      } else if (!session && /^(?:previous|previous step|last step)$/i.test(text)) changeStep(index - 1);
      else return false;
    } else return false;
    return true;
  });

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <ScreenHeader title={title} onBack={back} />
      {session && stage === "route" && (
        <View style={styles.sessionControls}>
          <PillButton style={styles.flex} height={50} label={session.active ? "Pause" : "Resume"}
            onPress={() => session.active ? pause() : follow()} />
          <PillButton style={styles.flex} height={50} kind="outline" label={session.active ? "Stop guidance" : "Route preview"}
            onPress={() => end()} />
        </View>
      )}
      <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}>
        {!request ? (
          <PillButton label="Choose a destination" onPress={() => router.replace("/navigate")} />
        ) : (
          <>
            {session && stage === "route" ? (
              <Text style={type.bodyBold}>To {target?.name}</Text>
            ) : <View style={styles.banner}>
              <Ionicons name="location" color={colors.white} size={26} />
              <View style={{ flex: 1 }}>
                {origin && (stage === "route" || stage === "places") &&
                  <Text style={[type.sub, styles.light]}>From {origin.name}</Text>}
                <Text style={[type.h3, styles.light]}>To {stage === "route" || replanning ? target?.name : request.destination}</Text>
                {stage === "route" && walk && <Text style={[type.bodyBold, styles.light]}>
                  {distance(walk.distance)} · About {Math.max(1, Math.round(walk.duration / 60))} min
                </Text>}
              </View>
            </View>}
            {!!error && <Text accessibilityRole="alert" style={[type.bodyBold, { color: colors.rose }]}>{error}</Text>}
            {!!error && !!retry.current && !busy && <PillButton label="Try again" onPress={() => retry.current?.()} />}
            {busy ? (
              <Card style={styles.card}>
                <ActivityIndicator color={colors.terraDeep} size="large" />
                <Text accessibilityLiveRegion="polite" style={[type.bodyBold, styles.center]}>{busy}</Text>
                <PillButton label="Cancel" kind="soft" onPress={cancel} />
              </Card>
            ) : stage === "start" ? (
              <>
                <Text style={type.h3}>Where will you start?</Text>
                <Text style={type.body}>Choose Use my location for a single GPS fix, or type a starting point below. You can also say “Start at” followed by an address.</Text>
                <Text style={type.sub}>Photon looks up the places you enter. OpenStreetMap.de uses both points to plan your walk.</Text>
                <PillButton label="Use my location" onPress={locate} />
                <Card style={styles.card}>
                  <SectionLabel>Or enter a starting point</SectionLabel>
                  <TextInput accessibilityLabel="Starting point" value={input} onChangeText={setInput}
                    placeholder="Landmark or address, city" placeholderTextColor={colors.muted} style={styles.field}
                    returnKeyType="search" onSubmitEditing={findStart} />
                  <PillButton label="Find starting point" kind="outline" onPress={findStart} />
                </Card>
              </>
            ) : stage === "route" && walk && origin && target && step ? (
              <>
                {session ? (
                  <>
                    <Card style={[styles.card, { backgroundColor: session.progress ? colors.greenSoft : colors.amberSoft }]}>
                      <SectionLabel>{session.active ? "Live walking guidance" : "Guidance is off"}</SectionLabel>
                      <Text style={type.h3} accessibilityLiveRegion={session.progress ? "polite" : "assertive"}>{session.message}</Text>
                      {session.progress && <>
                        <Text style={type.bodyBold}>{routeDistance(session.progress.remaining, session.progress.accuracy)} left on route</Text>
                        <Text style={type.body}>GPS accuracy ±{Math.ceil(session.progress.accuracy)} m</Text>
                      </>}
                      <PillButton label="Read directions aloud" kind="soft" height={50}
                        onPress={() => say(guidanceSummary(session), { force:true, private:true, intentional:true })} />
                    </Card>
                    {session.progress && <RouteTrace path={walk.path} step={walk.steps[session.progress.next].point}
                      position={session.progress.position} />}
                    <Text style={type.sub}>{session.progress ? "Blue marks your position. Green marks the next step. " : ""}{guidanceNote}</Text>
                  </>
                ) : (
                  <>
                    {!!gap && <Text style={[type.bodyBold, {color:colors.amber}]}>{gap}</Text>}
                    <PillButton label="Start guidance" onPress={follow} />
                    <Text style={type.body}>Follow turns on screen using GPS. {guidanceNote}</Text>
                    <RouteTrace path={walk.path} step={step.point} />
                    <Card style={styles.card}>
                      <SectionLabel>{`Step ${index + 1} of ${walk.steps.length}`}</SectionLabel>
                      <Text style={type.h3} accessibilityLiveRegion="polite">{step.instruction}</Text>
                      {step.distance > 0 && <Text style={type.bodyBold}>{distance(step.distance)}</Text>}
                      <PillButton label="Read step aloud" height={50} kind="soft"
                        onPress={() => changeStep(index, true)}
                        icon={<Ionicons name="volume-high" size={21} color={colors.terraDeep} />} />
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        {index > 0 && <PillButton style={styles.flex} kind="outline" label="Previous" onPress={() => changeStep(index - 1)} />}
                        {index < walk.steps.length - 1
                          ? <PillButton style={styles.flex} label="Next step" onPress={() => changeStep(index + 1)} />
                          : <PillButton style={styles.flex} label="Done" onPress={() => router.dismissTo("/navigate")} />}
                      </View>
                    </Card>
                  </>
                )}
                <PillButton label="Replan" kind="soft" onPress={replan} />
                <PillButton label={"Open in " + request.provider} kind="outline" onPress={() => handoff()} />
              </>
            ) : (
              <>
                <Text style={type.body}>{stage === "origins" ? "Choose where your walk begins." : "Check the address before choosing your destination."}</Text>
                <Text style={type.bodyBold}>Select a result or say “Choose” and its number.</Text>
                {places.map((place, i) => <Row key={i} title={place.name}
                  subtitle={[origin && stage === "places" ? distance(range(origin, place)) + " straight-line distance" : "", place.address].filter(Boolean).join(" · ")}
                  icon={<Text style={[type.bodyBold, { color: colors.terraDeep }]}>{i + 1}</Text>}
                  right={<Ionicons name="chevron-forward" size={20} color={colors.muted} />}
                  onPress={() => choose(place)} />)}
                <PillButton label="Change starting point" kind="outline" onPress={() => show("start")} />
              </>
            )}
          </>
        )}
        <Pressable accessibilityRole="link" style={{ paddingVertical: 14 }}
          onPress={() => Linking.openURL("https://www.openstreetmap.org/copyright").catch(() => setError("Visit openstreetmap.org/copyright for map credits."))}>
          <Text style={[type.sub, styles.center, { textDecorationLine: "underline" }]}>© OpenStreetMap contributors · Photon · routing.openstreetmap.de</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  sessionControls: { flexDirection:"row", gap:8, paddingHorizontal:space.screen, paddingBottom:6 },
  body: { padding: space.screen, paddingTop: 8, gap: 14 },
  light: { color: colors.white },
  center: { textAlign: "center" },
  flex: { flex: 1, paddingHorizontal: 8 },
  card: { padding: 16, gap: 12 },
  banner: { padding: 18, backgroundColor: colors.terra, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 12 },
  field: { fontFamily: font.body, fontSize: 17, color: colors.ink, borderWidth: 1, borderColor: colors.fieldBorder,
    backgroundColor: colors.bg, borderRadius: 14, paddingHorizontal: 12, minHeight: 54 },
});
