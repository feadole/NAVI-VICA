import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator, BackHandler, Keyboard, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Location from "expo-location";
import { Card, Row, ScreenHeader, PillButton, SectionLabel } from "../components/ui";
import { RouteTrace } from "../components/RouteTrace";
import { colors, font, space, type } from "../theme";
import { directionsBetween, takeWalkRequest } from "../lib/directions";
import { findPlaces, getWalk, type Place, type Walk } from "../lib/walking";
import { speak, stop } from "../lib/speech";

const distance = (meters: number) => meters < 1000 ? Math.round(meters) + " m" : (meters / 1000).toFixed(1) + " km";
const coords = (place: Place) => place.lat + "," + place.lon;
type Stage = "start" | "origins" | "places" | "route";

export default function WalkScreen() {
  const [request] = useState(takeWalkRequest);
  const [stage, setStage] = useState<Stage>("start");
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

  const cancel = useCallback(() => {
    current.current?.abort();
    current.current = null;
    setBusy("");
    stop();
  }, []);
  useFocusEffect(useCallback(() => cancel, [cancel]));

  const show = useCallback((next: Stage) => {
    setStage(next);
    setError("");
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, []);

  const back = useCallback(() => {
    cancel();
    if (stage === "route") return show("places");
    if (stage !== "start") return show("start");
    if (router.canGoBack()) router.back();
    else router.replace("/navigate");
  }, [cancel, show, stage]);

  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!current.current && stage === "start") return false;
      if (current.current) cancel();
      else back();
      return true;
    });
    return () => sub.remove();
  }, [back, cancel, stage]));

  async function run(label: string, task: (signal: AbortSignal) => Promise<void>) {
    if (current.current) return;
    Keyboard.dismiss();
    const controller = new AbortController();
    current.current = controller;
    setBusy(label);
    setError("");
    const timer = setTimeout(() => {
      if (current.current !== controller) return;
      cancel();
      setError("That took too long. Try again or open a map app from Navigate.");
    }, 22000);
    try {
      await task(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error && !/failed to fetch|network request failed/i.test(e.message)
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

  async function search(text: string, signal: AbortSignal, start?: Place) {
    const results = await findPlaces(text, start, signal);
    if (signal.aborted) return;
    if (!results.length) {
      setError("No matches found. Try a full street name and city or choose another place.");
      return;
    }
    setOrigin(start);
    setPlaces(results);
    show(start ? "places" : "origins");
  }

  function useLocation() {
    void run("Finding your location…", async signal => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (signal.aborted) return;
      if (!permission.granted) throw new Error("Location is off. Enter a starting point below.");
      const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
        .catch(() => null);
      if (signal.aborted) return;
      if (!fix || (fix.coords.accuracy ?? 0) > 150) {
        throw new Error("Couldn’t get a close enough location. Enter your starting point instead.");
      }
      setBusy("Finding destinations…");
      await search(request!.destination, signal, {
        name: "My location", address: "", lat: fix.coords.latitude, lon: fix.coords.longitude,
      });
    });
  }

  function choose(place: Place) {
    if (stage === "origins") {
      void run("Finding destinations…", signal => search(request!.destination, signal, place));
    } else if (origin) {
      void run("Planning your walk…", async signal => {
        const route = await getWalk(origin, place, signal);
        if (signal.aborted) return;
        setTarget(place);
        setWalk(route);
        setIndex(0);
        show("route");
      });
    }
  }

  function changeStep(next: number) {
    stop();
    setIndex(next);
  }

  const step = walk?.steps[index];
  const title = stage === "start" ? "Plan a walk" : stage === "route" ? "Walking route"
    : stage === "origins" ? "Choose a start" : "Choose a place";
  const findStart = () => input.trim()
    ? void run("Finding starting points…", signal => search(input.trim(), signal))
    : setError("Enter a starting point, including the town or city.");

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <ScreenHeader title={title} onBack={back} />
      <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.body}>
        {!request ? (
          <PillButton label="Choose a destination" onPress={() => router.replace("/navigate")} />
        ) : (
          <>
            <View style={styles.banner}>
              <Ionicons name="location" color={colors.white} size={26} />
              <View style={{ flex: 1 }}>
                {origin && (stage === "route" || stage === "places") &&
                  <Text style={[type.sub, styles.light]}>From {origin.name}</Text>}
                <Text style={[type.h3, styles.light]}>To {stage === "route" ? target?.name : request.destination}</Text>
                {stage === "route" && walk && <Text style={[type.bodyBold, styles.light]}>
                  {distance(walk.distance)} · About {Math.max(1, Math.round(walk.duration / 60))} min
                </Text>}
              </View>
            </View>
            {!!error && <Text accessibilityRole="alert" style={[type.bodyBold, { color: colors.red }]}>{error}</Text>}
            {busy ? (
              <Card style={styles.card}>
                <ActivityIndicator color={colors.terra} size="large" />
                <Text accessibilityLiveRegion="polite" style={[type.bodyBold, styles.center]}>{busy}</Text>
                <PillButton label="Cancel" kind="soft" onPress={cancel} />
              </Card>
            ) : stage === "start" ? (
              <>
                <Text style={type.h3}>Where will you start?</Text>
                <Text style={type.body}>Photon looks up the places you enter. OpenStreetMap.de uses both points to plan your walk. You can use GPS once or type a starting point.</Text>
                <PillButton label="Use my location" onPress={useLocation}
                  icon={<Ionicons name="locate" size={23} color={colors.white} />} />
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
                <RouteTrace path={walk.path} step={step.point} />
                <Text style={type.sub}>Route outline · Green marks the selected step. This preview does not track your position or check for obstacles.</Text>
                <Card style={styles.card}>
                  <SectionLabel>{`Step ${index + 1} of ${walk.steps.length}`}</SectionLabel>
                  <Text style={type.h3} accessibilityLiveRegion="polite">{step.instruction}</Text>
                  {step.distance > 0 && <Text style={type.bodyBold}>{distance(step.distance)}</Text>}
                  <PillButton label="Read step aloud" height={50} kind="soft"
                    onPress={() => speak(step.instruction + (step.distance > 0 ? " Continue for " + Math.round(step.distance) + " meters." : ""))}
                    icon={<Ionicons name="volume-high" size={21} color={colors.terra} />} />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {index > 0 && <PillButton style={styles.flex} kind="outline" label="Previous" onPress={() => changeStep(index - 1)} />}
                    {index < walk.steps.length - 1
                      ? <PillButton style={styles.flex} label="Next step" onPress={() => changeStep(index + 1)} />
                      : <PillButton style={styles.flex} label="Done" onPress={() => router.dismissTo("/navigate")} />}
                  </View>
                </Card>
                <PillButton label={"Open in " + request.provider} kind="outline" onPress={() => {
                  stop();
                  Linking.openURL(directionsBetween(request.provider, coords(origin), coords(target)))
                    .catch(() => setError("Couldn’t open the map app. Try another provider in Navigate."));
                }} />
              </>
            ) : (
              <>
                <Text style={type.body}>{stage === "origins" ? "Choose where your walk begins." : "Check the address before choosing your destination."}</Text>
                {places.map((place, i) => <Row key={i} title={place.name} subtitle={place.address}
                  icon={<Ionicons name="location-outline" size={22} color={colors.terra} />}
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
  body: { padding: space.screen, paddingTop: 8, gap: 14 },
  light: { color: colors.white },
  center: { textAlign: "center" },
  flex: { flex: 1, paddingHorizontal: 8 },
  card: { padding: 16, gap: 12 },
  banner: { padding: 18, backgroundColor: colors.terra, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 12 },
  field: { fontFamily: font.body, fontSize: 17, color: colors.ink, borderWidth: 1, borderColor: colors.fieldBorder,
    backgroundColor: colors.bg, borderRadius: 14, paddingHorizontal: 12, minHeight: 54 },
});
