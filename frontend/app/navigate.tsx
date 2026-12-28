import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Linking, Platform,
  Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Circle, Path } from "react-native-svg";
import * as Location from "expo-location";
import { colors, font, radius, space, type } from "../theme";
import { ScreenHeader } from "../components/ui";
import { isPlaceSearch, mapLink, takeDestination, prepareWalk, type MapsProvider } from "../lib/directions";
import { getState, setState } from "../lib/store";
import { speak } from "../lib/speech";

const providers: MapsProvider[] = Platform.OS === "ios"
  ? ["Apple Maps", "Google Maps", "Yandex"]
  : ["Google Maps", "Yandex"];

const shortcuts = [
  { title: "Home", icon: "home", fg: colors.terra, bg: colors.terraSoft, query: "home" },
  { title: "Pharmacy", icon: "medkit", fg: "#087457", bg: "#D9F6EB", query: "Pharmacy near me" },
  { title: "Bus stop", icon: "bus", fg: "#99510B", bg: "#FFF0CE", query: "Bus stop near me" },
  { title: "Groceries", icon: "cart", fg: "#7A3EC6", bg: "#F1E7FF", query: "Grocery store near me" },
  { title: "Park", icon: "leaf", fg: "#37691B", bg: "#E6F5D6", query: "Park near me" },
  { title: "Hospital", icon: "business", fg: colors.red, bg: colors.redFaint, query: "Hospital near me" },
] as const;

const isHome = (s: string) => /^(?:my )?home[.!?]?$/i.test(s.trim());

function RouteArt() {
  return (
    <Svg width={152} height={73} viewBox="0 0 152 73" style={styles.art} pointerEvents="none">
      <Path d="M8 62 L42 21 L90 32 L113 0 M25 0 L66 56 L117 39 L152 55 M91 69 L121 26 L152 14" stroke="white" opacity={0.12} strokeWidth={7} fill="none" />
      <Path d="M21 39 C47 -6 73 79 113 40" stroke="#BCF2F1" strokeWidth={3} strokeLinecap="round" strokeDasharray="4 7" fill="none" />
      <Circle cx={21} cy={39} r={6} stroke="white" strokeWidth={3} fill="#89E3E1" />
      <Path d="M113 42 Q98 29 98 20 A15 15 0 1 1 128 20 Q128 29 113 42" fill="#FFF" />
      <Circle cx={113} cy={20} r={6} fill={colors.terra} />
    </Svg>
  );
}

function ShareLocation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState("");
  const request = useRef(0);

  useFocusEffect(useCallback(() => {
    setBusy(false);
    setError("");
    setFallback("");
    return () => { request.current++; };
  }, []));

  async function share() {
    if (busy) return;
    const token = ++request.current;
    setBusy(true);
    setError("");
    setFallback("");
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pin = "";
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (request.current !== token) return;
      if (!permission.granted) {
        setError("To share a pin, allow location access in Settings. You can still open directions.");
        return;
      }
      const position = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 15000); }),
      ]);
      if (request.current !== token) return;
      if (!position) {
        setError("Location timed out. Check your GPS and try again.");
        return;
      }
      const { latitude, longitude } = position.coords;
      pin = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
      // Use the system chooser. Never preselect a contact, send an SMS, or
      // retain the coordinates in the user's activity history.
      await Share.share({ message: `My approximate location is ${pin}` });
    } catch (e) {
      if (request.current !== token || (e instanceof Error && e.name === "AbortError")) return;
      setError(pin ? "Sharing is unavailable. You can copy this link instead." : "Location is unavailable. Turn on location services and try again.");
      setFallback(pin);
    } finally {
      clearTimeout(timer);
      if (request.current === token) setBusy(false);
    }
  }

  return (
    <View>
      <Pressable
        accessibilityRole="button" accessibilityState={{ busy }}
        onPress={busy ? () => { request.current++; setBusy(false); } : share}
        style={({ pressed }) => [styles.share, pressed && styles.pressed]}
      >
        {busy ? <ActivityIndicator color={colors.terra} /> : <Ionicons name="share-social-outline" size={24} color={colors.terra} />}
        <View style={{ flex: 1 }}>
          <Text style={type.bodyBold}>{busy ? "Finding your location…" : "Share my location"}</Text>
          <Text style={type.sub}>{busy ? "Tap to cancel" : "Choose who gets a one-time map pin."}</Text>
        </View>
        <Ionicons name={busy ? "close" : "chevron-forward"} size={20} color={colors.muted} />
      </Pressable>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!fallback && <Text selectable style={type.body}>{fallback}</Text>}
    </View>
  );
}

export default function NavigateScreen() {
  const [home, setHome] = useState(getState().profile.homeAddress ?? "");
  const [dest, setDest] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [provider, setProvider] = useState<MapsProvider>(providers[0]);
  const [message, setMessage] = useState("");
  const [opening, setOpening] = useState(false);
  const field = useRef<TextInput>(null);
  const scroll = useRef<ScrollView>(null);

  useFocusEffect(useCallback(() => {
    const destination = takeDestination();
    if (destination === null) return;
    const address = getState().profile.homeAddress ?? "";
    setDest(isHome(destination) ? address : destination.trim());
    setEditing(isHome(destination) && !address);
    setDraft(address);
    setMessage("");
    scroll.current?.scrollTo({ y: 0 });
  }, []));

  function editHome() {
    setDraft(home);
    setEditing(true);
    setMessage("");
    scroll.current?.scrollTo({ y: 0 });
  }

  function saveHome(value: string | null) {
    const address = value?.trim() ?? "";
    if (value !== null && (!address || isHome(address) || isPlaceSearch(address))) {
      setMessage("Enter a specific address, including your town or city.");
      return;
    }
    setState((s) => ({ profile: { ...s.profile, homeAddress: address || undefined } }));
    setHome(address);
    setDest(address);
    setEditing(false);
    setMessage("");
    Keyboard.dismiss();
    speak(address ? "Home saved on this phone." : "Home removed.");
  }

  const search = isPlaceSearch(dest);
  async function openMaps(preview = false) {
    if (opening) return;
    if (isHome(dest)) {
      if (!home) return editHome();
      setDest(home);
      setMessage("");
      return;
    }
    if (!dest.trim()) {
      field.current?.focus();
      setMessage("Enter a destination or choose a shortcut below.");
      scroll.current?.scrollTo({ y: 0 });
      return;
    }
    Keyboard.dismiss();
    if (preview) {
      prepareWalk(dest.trim(), provider);
      router.push("/walk");
      return;
    }
    setOpening(true);
    setMessage("");
    try {
      await Linking.openURL(mapLink(provider, dest));
    } catch {
      setMessage(`Couldn’t open ${provider}. Choose another map or check your internet connection.`);
      scroll.current?.scrollTo({ y: 0 });
    } finally {
      setOpening(false);
    }
  }

  const action = opening ? "Opening…" : isHome(dest) ? (home ? "Show home address" : "Set home address")
    : search ? "Find places" : "Walking directions";

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScreenHeader title="Navigate" onBack={() => router.canGoBack() ? router.back() : router.replace("/home")} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <RouteArt />
            <Text style={styles.heading}>{editing ? "Home" : "Where to?"}</Text>
            <View style={styles.field}>
              <Ionicons name={editing ? "home-outline" : "location-outline"} color={colors.terra} size={24} />
              <TextInput
                ref={field}
                accessibilityLabel={editing ? "Home address" : "Destination"}
                placeholder={editing ? "Street, city" : "Place or address"}
                placeholderTextColor={colors.muted}
                value={editing ? draft : dest}
                onChangeText={(text) => { setMessage(""); if (editing) setDraft(text); else setDest(text); }}
                onSubmitEditing={() => editing ? saveHome(draft) : openMaps(true)}
                autoCapitalize="words"
                returnKeyType={editing ? "done" : "go"}
                style={styles.input}
              />
              {!!(editing ? draft : dest) && (
                <Pressable accessibilityRole="button" accessibilityLabel="Clear text" style={styles.clear}
                  onPress={() => { if (editing) setDraft(""); else setDest(""); setMessage(""); field.current?.focus(); }}>
                  <Ionicons name="close-circle" color={colors.muted} size={22} />
                </Pressable>
              )}
            </View>
            <Text style={styles.caption}>
              {editing ? "Saved on this device. Anyone using this profile can see the address."
                : "Preview your walk here or open a map app."}
            </Text>
          </View>
          {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
          {editing ? (
            <>
              <Pressable accessibilityRole="button" onPress={() => saveHome(draft)} style={styles.action}>
                <Text style={type.button}>Save home</Text>
              </Pressable>
              {!!home && <Pressable accessibilityRole="button" onPress={() => saveHome(null)} style={styles.link}>
                <Text style={[type.bodyBold, { color: colors.red }]}>Remove saved home</Text>
              </Pressable>}
              <Pressable accessibilityRole="button" onPress={() => { setEditing(false); setMessage(""); }} style={styles.link}>
                <Text style={type.bodyBold}>Cancel</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.headingRow}>
                <Text style={styles.section}>Quick places</Text>
                {!!home && <Pressable accessibilityRole="button" onPress={editHome} style={styles.link}>
                  <Text style={[type.bodyBold, { color: colors.terra }]}>Edit home</Text>
                </Pressable>}
              </View>
              <View style={styles.grid}>
                {shortcuts.map(({ title, query, icon, fg, bg }) => {
                  const value = query === "home" ? home : query;
                  const selected = !!value && (dest.trim().toLowerCase() === value.toLowerCase() ||
                    (query !== "home" && dest.trim().toLowerCase() === title.toLowerCase()));
                  return (
                    <Pressable
                      key={title} accessibilityRole="button" accessibilityState={{ selected }}
                      accessibilityLabel={query === "home" && !home ? "Set home address" : title}
                      onPress={() => {
                        if (!value) return editHome();
                        setDest(value); setMessage(""); Keyboard.dismiss(); speak(title);
                      }}
                      style={({ pressed }) => [styles.place, selected && styles.selected, pressed && styles.pressed]}
                    >
                      <View style={[styles.chip, { backgroundColor: bg }]}>
                        <Ionicons name={icon} size={22} color={fg} />
                      </View>
                      <Text style={styles.placeLabel}>{title}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Plan a walk"
                onPress={() => openMaps(true)} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
                <Ionicons name="footsteps" size={23} color={colors.white} />
                <Text style={[type.button, { flexShrink: 1 }]}>Plan a walk</Text>
                <Ionicons name="arrow-forward" color={colors.white} size={20} />
              </Pressable>
              <Text style={styles.section}>Open with</Text>
              <View style={styles.providers}>
                {providers.map(name => (
                  <Pressable key={name} accessibilityRole="button" accessibilityState={{ selected: provider === name }}
                    onPress={() => { setProvider(name); setMessage(""); }}
                    style={[styles.provider, name === provider && styles.selected]}>
                    <Text style={[styles.placeLabel, name === provider && { color: colors.terraDeep }]}>{name}</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={action} accessibilityState={{ busy: opening }} disabled={opening}
                onPress={() => openMaps()} style={({ pressed }) => [styles.action, styles.external, pressed && styles.pressed]}>
                <Ionicons name={search ? "search" : "walk"} size={23} color={colors.terraDeep} />
                <Text style={[type.button, { flexShrink: 1, color: colors.terraDeep }]}>{action}</Text>
                <Ionicons name="open-outline" color={colors.terraDeep} size={20} />
              </Pressable>
              <ShareLocation />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: space.screen, paddingTop: 6, paddingBottom: 28, gap: 12, maxWidth: 620, width: "100%", alignSelf: "center" },
  hero: { borderRadius: radius.card, padding: 18, backgroundColor: colors.terra, gap: 12, overflow: "hidden" },
  art: { position: "absolute", right: 0, top: 0 },
  heading: { ...type.h2, color: colors.white, alignSelf: "flex-start", backgroundColor: colors.terra },
  field: { backgroundColor: colors.card, borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12 },
  input: { ...type.body, flex: 1, minHeight: 55, paddingRight: 6 },
  clear: { minHeight: 48, minWidth: 44, alignItems: "center", justifyContent: "center" },
  caption: { ...type.sub, color: colors.white },
  headingRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" },
  section: { fontFamily: font.bodyBold, color: colors.ink, fontSize: 19, marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  place: {
    flexBasis: "30%", flexGrow: 1, alignItems: "center", gap: 6, paddingVertical: 11,
    backgroundColor: colors.card, borderRadius: radius.chip, borderWidth: 1.5, borderColor: colors.cardBorder,
  },
  placeLabel: { fontFamily: font.bodyBold, fontSize: 15, color: colors.ink, textAlign: "center" },
  chip: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  providers: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  provider: {
    borderRadius: 14, flexGrow: 1, flexBasis: 87, minHeight: 48, paddingVertical: 8, paddingHorizontal: 6,
    justifyContent: "center", borderWidth: 1.5, borderColor: colors.cardBorder, backgroundColor: colors.card,
  },
  selected: { borderColor: colors.terra, backgroundColor: colors.terraFaintBg },
  action: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, backgroundColor: colors.terra,
    borderRadius: 18, minHeight: 56, padding: 12,
  },
  external: { backgroundColor: colors.terraFaintBg, borderWidth: 1, borderColor: colors.fieldBorder },
  share: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius.chip, backgroundColor: colors.card, padding: 15 },
  link: { alignItems: "center", justifyContent: "center", minHeight: 44 },
  pressed: { opacity: 0.75 },
  error: { ...type.body, color: colors.red, paddingVertical: 6 },
});
