import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator, BackHandler, Keyboard, Linking, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "../components/Pressable";
import { Disclosure } from "../components/Disclosure";
import { askingDistance, choiceIndex, guidanceSummary, range, routeDistance, sayDistance, startsGuidance } from "../lib/guidance";
import { currentPosition, useGuidanceCommands, useWalkingGuide } from "../lib/guidanceSession";
import { Card, Row, ScreenHeader, PillButton, SectionLabel } from "../components/ui";
import { useMapReview } from "../components/MapReview";
import { RouteTrace } from "../components/RouteTrace";
import { colors, font, space, type } from "../theme";
import { directionsBetween, mapLink, takeWalkRequest } from "../lib/directions";
import { findPlaces, getWalk, rankWalks, walkingMinutes, type NearbyPlace, type Place, type Walk } from "../lib/walking";
import { speak as say, stop } from "../lib/speech";

const speak = (text: string) => say(text, {force:true, private:true});

const distance = (meters: number) => meters < 1000 ? Math.round(meters) + " m" : (meters / 1000).toFixed(1) + " km";
const startPrompt = "Where will you start? Say use my location, or start at followed by an address. Online map providers will receive both places.";
const guidanceNote = "Keep this screen open. GPS can be inaccurate. Check crossings and obstacles.";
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
  const pharmacy = request?.destination === "nearest pharmacy";
  const autoLocate = useRef(pharmacy);
  const locateRef = useRef(locate);
  locateRef.current = locate;
  const { session, start, pause, end } = useWalkingGuide();
  const [stage, setStage] = useState<Stage>("start");
  const [replanning, setReplanning] = useState(false);
  const priorPlaces = useRef<Place[]>([]);
  const [input, setInput] = useState("");
  const [manualStart, setManualStart] = useState(false);
  const [overview, setOverview] = useState(false);
  const [origin, setOrigin] = useState<Place>();
  const [target, setTarget] = useState<NearbyPlace>();
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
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
    if (!request || current.current || stage !== "start") return;
    if (autoLocate.current) {
      autoLocate.current = false;
      locateRef.current();
    } else speak(startPrompt);
  }, [request, stage]));
  useFocusEffect(useCallback(() => cancel, [cancel]));

  function report(message: string) {
    setError(message);
    speak(message);
  }

  const show = useCallback((next: Stage) => {
    retry.current = null;
    setOverview(false);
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
    if (manualStart) {
      setManualStart(false);
      return show("start");
    }
    if (replanning) {
      setReplanning(false);
      setPlaces(priorPlaces.current);
      speak("Back to the route preview. Guidance is off.");
      return show("route");
    }
    if (router.canGoBack()) router.back();
    else router.replace("/navigate");
  }, [cancel, end, show, stage, replanning, manualStart]);

  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!current.current && stage === "start" && !replanning && !manualStart) return false;
      if (current.current) cancel();
      else back();
      return true;
    });
    return () => sub.remove();
  }, [back, cancel, stage, replanning, manualStart]));

  async function run(label: string, task: (signal: AbortSignal) => Promise<void>) {
    if (current.current) return;
    Keyboard.dismiss();
    retry.current = () => { void run(label, task); };
    const controller = new AbortController();
    current.current = controller;
    scroll.current?.scrollTo({ y: 0, animated: false });
    setBusy(label);
    speak(label);
    setError("");
    const timer = setTimeout(() => {
      if (current.current !== controller) return;
      cancel();
      report("That took too long. Try again or open a map app.");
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

  function readPlaces(results: NearbyPlace[], start?: Place) {
    const list = results.map((p, i) => {
      const hint = p.address.split(",").slice(0, 2).join(",");
      const meters = p.walkingSeconds ? ", about " + walkingMinutes(p.walkingSeconds) + " on foot" : start ? ", about " + sayDistance(range(start, p)) + " in a straight line" : "";
      return (i + 1) + ". " + p.name + (hint ? ", " + hint : "") + meters;
    });
    speak(list.join(". ") + ". Say choose and the number, or repeat for the list.");
  }

  async function search(text: string, signal: AbortSignal, start?: Place) {
    const results = await findPlaces(text, start, signal);
    if (signal.aborted) return;
    if (!results.length) {
      report(start && pharmacy ? "No pharmacies found within 5 kilometres on this map. Try another start or open Maps."
        : "No matches found. Try a full street name and city or choose another place.");
      return;
    }
    if (!replanning) setOrigin(start);
    if (start && pharmacy) {
      const label = "I’ll check which pharmacy is quickest to walk to.";
      setBusy(label);
      speak(label);
      let ranked: NearbyPlace[] = [];
      try {
        ranked = await rankWalks(start, results, signal);
      } catch {
        if (signal.aborted) return;
        setPlaces(results);
        show("places");
        report("I couldn’t compare walking times. Say repeat for nearby pharmacies, or choose one to try its route.");
        return;
      }
      if (signal.aborted) return;
      if (!ranked.length) {
        report("I couldn’t find a mapped walking route to a nearby pharmacy. Try another start or open Maps.");
        return;
      }
      setPlaces(ranked);
      // Space the table and route requests to the public walking service.
      if (results.length > 1) await new Promise(resolve => setTimeout(resolve, 1050));
      for (const candidate of ranked) {
        if (signal.aborted) return;
        try {
          await plan(start, candidate, signal, candidate === ranked[0] ? ranked.length : 0);
          return;
        } catch {
          if (signal.aborted) return;
          // A route can be unavailable even when the time matrix has an entry.
          if (candidate !== ranked[ranked.length - 1]) await new Promise(resolve => setTimeout(resolve, 1050));
        }
      }
      show("places");
      report("I couldn’t confirm a walking route. Check the addresses or open Maps.");
      return;
    }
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
    setManualStart(false);
    show("start");
  }

  async function plan(from: Place, to: NearbyPlace, signal: AbortSignal, compared = 0) {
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
    const address = pharmacy ? to.address.split(",").slice(0, 2).join(",") : "";
    const lead = compared > 1 ? "Fastest of " + compared + " mapped walks. " : "";
    speak(lead + "To " + to.name + (address ? ", " + address : "") + ", about " + walkingMinutes(route.duration) +
      " on foot, " + sayDistance(route.distance) + ". " + (gap ? gap + " " : "") +
      (pharmacy ? "Opening hours unverified. " : "") +
      "Say first step for a preview or start guidance for live GPS. " + guidanceNote);
  }

  async function fromHere(place: Place, signal: AbortSignal) {
    if (replanning && target) return plan(place, target, signal);
    return search(request!.destination, signal, place);
  }

  function locate() {
    setManualStart(false);
    void run(pharmacy && !replanning ? "Checking your location once to find nearby pharmacies on the map…" : "Finding your location…", async signal => {
      let fix;
      try {
        fix = await currentPosition(signal);
        if (signal.aborted) return;
        if (fix.coords.accuracy == null || !(fix.coords.accuracy > 0 && fix.coords.accuracy <= 50) ||
            !(Math.abs(Date.now() - fix.timestamp) <= 15000)) {
          throw new Error("Couldn’t get a close enough location. Enter your starting point instead.");
        }
      } catch (reason) {
        if (!signal.aborted) setManualStart(true);
        throw reason;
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

  const { ask, handle, card, cancel: cancelMap } = useMapReview();
  function handoff(provider = request?.provider) {
    if (!request || !provider) return;
    if (session?.active) pause(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
    try {
      // Only offer the two planned pins. Never send live GPS updates or
      // expose partial results, stale fixes or previous route coordinates.
      const route = stage === "route" && origin && target ? { origin, target } : undefined;
      ask({
        provider,
        summary: route ? "Walk from " + route.origin.name + " to " + route.target.name : "Find " + request.destination,
        detail: (session?.active ? "Guidance paused. " : "") + "I’ll share " +
          (route ? "the planned starting point and destination" : "only the destination") + " with " + provider + ".",
        url: route ? directionsBetween(provider, coords(route.origin), coords(route.target)) : mapLink(provider, request.destination),
      });
    } catch {
      report("I couldn’t use that address. Try a shorter place name and city in Navigate.");
    }
  }
  const title = stage === "start" ? "Plan a walk" : stage === "route" ? "Walking route"
    : stage === "origins" ? "Choose a start" : "Choose a place";
  const findStart = () => input.trim()
    ? void run("Finding starting points…", signal => search(input.trim(), signal))
    : report("Enter a starting point, including the town or city.");

  function follow() {
    if (!walk || session?.active) return;
    setOverview(false);
    scroll.current?.scrollTo({ y: 0 });
    const endGap = target ? range(target, walk.path[walk.path.length - 1]) : 0;
    start(walk, target?.name, endGap > 15 ? "The destination pin is about " + sayDistance(endGap) + " from the route end." : "");
  }

  useGuidanceCommands(text => {
    if (handle(text)) return true;
    if (!request) return false;
    if (session?.finished && /^(?:done|finish|go back|close|end walk)$/i.test(text)) {
      router.dismissTo("/navigate");
      return true;
    }
    if (/^(?:back|go back)$/i.test(text)) { back(); return true; }
    const google = /^(?:(?:open|use|switch to|show)(?: (?:this|route|this route|it))? (?:in |on )?)?google maps?$/i.test(text);
    const preferred = (stage === "route" || error) &&
      (/^open (?:the )?maps?(?: app)?$/i.test(text) || text.toLowerCase() === "open " + request.provider.toLowerCase());
    if (!current.current && (google || preferred)) {
      handoff(google ? "Google Maps" : request.provider);
      return true;
    }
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
      else if (/^(?:enter|type|set|change) (?:a |my |the )?(?:start(?:ing point)?|address)$/i.test(text)) {
        setManualStart(true);
        setError("");
        speak("Say start at, then the address and city.");
      } else if (at) {
        setManualStart(true);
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
      if (/^(?:open|show|close|hide) (?:the )?(?:route overview|route map|route details)$/i.test(text)) {
        const open = /^(?:open|show)/i.test(text);
        setOverview(open);
        if (!open) scroll.current?.scrollTo({ y: 0 });
        speak(open ? "Route overview. From " + origin?.name + " to " + target?.name + ", about " +
          sayDistance(walk.distance) + ". Say open " + request.provider + " to share both points." : "Route overview closed.");
      } else if (startsGuidance(text) || /^(?:take|guide|direct|navigate) me there$/i.test(text) || (session && /^(?:resume|continue)$/i.test(text))) {
        if (session?.active) speak(session.message);
        else follow();
      } else if (!session && pharmacy && /^(?:show |list )?(?:other|more|all) pharmacies$/i.test(text)) {
        back();
        readPlaces(places, origin);
      } else if (/^how long(?: will it take| is the walk| to get there| is it)?$/i.test(text)) {
        speak("The full walk to " + target?.name + " is about " + walkingMinutes(walk.duration) + ".");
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
      <ScreenHeader title={title} onBack={card ? cancelMap : back} />
      {!card && session && stage === "route" && (
        <View style={styles.sessionControls}>
          <PillButton style={styles.flex} height={50} label={session.finished ? "Done" : session.active ? "Pause" : "Resume"}
            onPress={() => session.finished ? router.dismissTo("/navigate") : session.active ? pause() : follow()} />
          <PillButton style={styles.flex} height={50} kind="outline" label={session.active ? "Stop guidance" : "Route preview"}
            onPress={() => end()} />
        </View>
      )}
      <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}>
        {card ?? (!request ? (
          <PillButton label="Choose a destination" onPress={() => router.replace("/navigate")} />
        ) : (
          <>
            {session && stage === "route" ? (
              <Text style={type.bodyBold}>To {target?.name}</Text>
            ) : <View style={styles.banner}>
              <Ionicons name="location" color={colors.white} size={26} />
              <View style={{ flex: 1 }}>
                {origin && (stage === "route" || stage === "places") &&
                  <Text style={[type.sub, styles.light]}>{stage === "route" && target?.walkingSeconds && target === places[0] && places.length > 1
                    ? "Fastest of " + places.length + " mapped walks" : "From " + origin.name}</Text>}
                <Text style={[type.h3, styles.light]}>To {stage === "route" || replanning ? target?.name : request.destination}</Text>
                {pharmacy && stage === "route" && !!target?.address &&
                  <Text style={[type.sub, styles.light]}>{target.address.split(",").slice(0, 2).join(",")}</Text>}
                {stage === "route" && walk && <Text style={[type.bodyBold, styles.light]}>
                  {distance(walk.distance)} · About {Math.max(1, Math.round(walk.duration / 60))} min
                </Text>}
              </View>
            </View>}
            {!!error && <Text accessibilityRole="alert" style={[type.bodyBold, { color: colors.rose }]}>{error}</Text>}
            {!!error && !!retry.current && !busy && !(stage === "start" && manualStart) &&
              <PillButton label="Try again" onPress={() => retry.current?.()} />}
            {busy ? (
              <Card style={styles.card}>
                <ActivityIndicator color={colors.terraDeep} size="large" />
                <Text accessibilityLiveRegion="polite" style={[type.bodyBold, styles.center]}>{busy}</Text>
                {pharmacy && <Text style={type.sub}>Map services receive the start and destinations. Live tracking is off.</Text>}
                <PillButton label="Cancel" kind="soft" onPress={cancel} />
              </Card>
            ) : stage === "start" ? (
              <>
                <Text style={type.h3}>Where will you start?</Text>
                <Text style={type.sub}>Map providers receive both places. “Use my location” checks GPS once.</Text>
                {!manualStart && <PillButton label="Use my location" onPress={locate} />}
                {manualStart ? <Card style={styles.card}>
                  <SectionLabel>Starting point</SectionLabel>
                  <TextInput accessibilityLabel="Starting point" value={input}
                    onChangeText={value => { setInput(value); setError(""); }}
                    placeholder="Landmark or address, city" placeholderTextColor={colors.muted} style={styles.field}
                    returnKeyType="search" onSubmitEditing={findStart} />
                  <PillButton label="Find starting point" onPress={findStart} />
                  <PillButton label="Use my location" kind="soft" onPress={locate} />
                </Card> : <PillButton label="Enter a starting point" kind="outline"
                  onPress={() => { setManualStart(true); setError(""); }} />}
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
                    <Text style={type.sub}>{guidanceNote}</Text>
                  </>
                ) : (
                  <>
                    {!!gap && <Text style={[type.bodyBold, {color:colors.amber}]}>{gap}</Text>}
                    <PillButton label="Start guidance" onPress={follow} />
                    <Text style={type.sub}>{pharmacy ? "Opening hours unverified. " : ""}{guidanceNote}</Text>
                    {pharmacy && places.length > 1 &&
                      <PillButton label="Other pharmacies" kind="outline" height={50}
                        onPress={() => { back(); readPlaces(places, origin); }} />}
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
                <PillButton label="Open in Google Maps" kind="outline" height={50} onPress={() => handoff("Google Maps")} />
                <PillButton label="Replan" kind="soft" onPress={replan} />
                <Disclosure title="Route overview" icon="navigate-outline" scroll={scroll}
                  open={overview} onToggle={() => setOverview(!overview)}>
                  <RouteTrace path={walk.path} step={session?.progress ? walk.steps[session.progress.next].point : step.point}
                    position={session?.progress?.position} />
                  {session?.progress && <Text style={type.sub}>Blue marks your position. Green marks the next step.</Text>}
                  {request.provider !== "Google Maps" && <PillButton label={"Open in " + request.provider} kind="outline" onPress={() => handoff()} />}
                </Disclosure>
              </>
            ) : (
              <>
                <Text style={type.body}>Check the address, then select a result or say “Choose” and its number.</Text>
                {places.map((place, i) => <Row key={i} title={place.name}
                  subtitle={[place.walkingSeconds ? "About " + walkingMinutes(place.walkingSeconds) + " on foot"
                    : origin && stage === "places" ? distance(range(origin, place)) + " straight-line distance" : "", place.address].filter(Boolean).join(" · ")}
                  icon={<Text style={[type.bodyBold, { color: colors.terraDeep }]}>{i + 1}</Text>}
                  right={<Ionicons name="chevron-forward" size={20} color={colors.muted} />}
                  onPress={() => choose(place)} />)}
                <PillButton label="Change starting point" kind="outline" onPress={() => show("start")} />
              </>
            )}
            {!!error && stage !== "route" && !busy && <>
              <Text style={type.sub}>Opening {request.provider} shares just the destination.</Text>
              <PillButton label={"Open " + request.provider} kind="outline" onPress={() => handoff()} />
            </>}
          </>
        ))}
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
  body: { padding: space.screen, paddingTop: 8, gap: 14, maxWidth: 620, width: "100%", alignSelf: "center" },
  light: { color: colors.white },
  center: { textAlign: "center" },
  flex: { flex: 1, paddingHorizontal: 8 },
  card: { padding: 16, gap: 12 },
  banner: { padding: 18, backgroundColor: colors.terra, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 12 },
  field: { fontFamily: font.body, fontSize: 17, color: colors.ink, borderWidth: 1, borderColor: colors.fieldBorder,
    backgroundColor: colors.bg, borderRadius: 14, paddingHorizontal: 12, minHeight: 54 },
});
