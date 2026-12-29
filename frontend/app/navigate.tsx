import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform,
  ScrollView, Share, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Circle, Path } from "react-native-svg";
import { Pressable } from "../components/Pressable";
import { Disclosure } from "../components/Disclosure";
import { colors, font, radius, space, type } from "../theme";
import { useMapReview } from "../components/MapReview";
import { ScreenHeader } from "../components/ui";
import {
  isPlaceSearch, mapLink, takeNavigationRequest, prepareWalk, requestedDestination, requestedTransit,
  googleMap, requestedGoogleMaps, supportsTransit, wantsNearestPharmacy, type MapMode, type MapsProvider,
} from "../lib/directions";
import { getState, setState } from "../lib/store";
import { speak } from "../lib/speech";
import { currentPosition, useGuidanceCommands } from "../lib/guidanceSession";
import { startsGuidance } from "../lib/guidance";

const appleBrowser = Platform.OS === "web" && typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
const providers: MapsProvider[] = Platform.OS === "ios" || appleBrowser
  ? ["Google Maps", "Apple Maps", "Yandex"]
  : ["Google Maps", "Yandex"];

function transitPrompt(destination: string, provider: MapsProvider) {
  if (!destination.trim() || isPlaceSearch(destination)) {
    return "For transit, say destination followed by a specific place or street address.";
  }
  return "For transit to " + destination + ", say open " + provider + " to share the destination. Check routes and service there.";
}

const shortcuts = [
  { title: "Home", icon: "home", fg: colors.terraDeep, bg: colors.terraSoft, query: "home" },
  { title: "Pharmacy", icon: "medkit", fg: colors.greenDeep, bg: colors.greenSoft, query: "Pharmacy" },
  { title: "Bus stop", icon: "bus", fg: colors.amber, bg: colors.amberSoft, query: "Bus stop near me" },
  { title: "Groceries", icon: "cart", fg: colors.purple, bg: colors.purpleSoft, query: "Grocery store near me" },
  { title: "Park", icon: "leaf", fg: colors.greenDeep, bg: colors.greenSoft, query: "Park near me" },
  { title: "Hospital", icon: "business", fg: colors.rose, bg: colors.redFaint, query: "Hospital near me" },
] as const;

const isHome = (s: string) => /^(?:my )?home[.!?]?$/i.test(s.trim());

function RouteArt() {
  return (
    <Svg width={152} height={73} viewBox="0 0 152 73" style={styles.art} pointerEvents="none">
      <Path d="M8 62 L42 21 L90 32 L113 0 M25 0 L66 56 L117 39 L152 55 M91 69 L121 26 L152 14" stroke="white" opacity={0.12} strokeWidth={7} fill="none" />
      <Path d="M21 39 C47 -6 73 79 113 40" stroke="#BCF2F1" strokeWidth={3} strokeLinecap="round" strokeDasharray="4 7" fill="none" />
      <Circle cx={21} cy={39} r={6} stroke="white" strokeWidth={3} fill="#89E3E1" />
      <Path d="M113 42 Q98 29 98 20 A15 15 0 1 1 128 20 Q128 29 113 42" fill="#FFF" />
      <Circle cx={113} cy={20} r={6} fill={colors.sage} />
    </Svg>
  );
}

function ShareLocation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState("");
  const request = useRef<AbortController | null>(null);

  useFocusEffect(useCallback(() => {
    setBusy(false);
    setError("");
    setFallback("");
    return () => { request.current?.abort(); };
  }, []));

  async function share() {
    if (busy) return;
    const token = request.current = new AbortController();
    setBusy(true);
    setError("");
    setFallback("");
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pin = "";
    try {
      const position = await Promise.race([
        currentPosition(token.signal),
        new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 15000); }),
      ]);
      if (token.signal.aborted) return;
      if (!position || !(Math.abs(Date.now() - position.timestamp) <= 15000) ||
          position.coords.accuracy == null || !(position.coords.accuracy > 0 && position.coords.accuracy <= 50)) {
        const warning = "I couldn’t get a recent, accurate location. Check your GPS and try again.";
        setError(warning);
        speak(warning);
        return;
      }
      const { latitude, longitude } = position.coords;
      pin = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
      // Use the system chooser. Never preselect a contact, send an SMS, or
      // retain the coordinates in the user's activity history.
      await Share.share({ message: `My approximate location is ${pin}` });
    } catch (e) {
      if (token.signal.aborted || (e instanceof Error && e.name === "AbortError")) return;
      const warning = pin ? "Sharing is unavailable. You can copy this link instead." : "Location is unavailable. Turn on location services and try again.";
      setError(warning);
      speak(warning);
      setFallback(pin);
    } finally {
      clearTimeout(timer);
      if (!token.signal.aborted) setBusy(false);
      token.abort();
    }
  }

  return (
    <View>
      <Pressable
        accessibilityRole="button" accessibilityLabel={busy ? "Cancel location request" : "Share my location"} accessibilityState={{ busy }}
        onPress={busy ? () => { request.current?.abort(); setBusy(false); } : share}
        style={({ pressed }) => [styles.share, pressed && styles.pressed]}
      >
        {busy ? <ActivityIndicator color={colors.terraDeep} /> : <Ionicons name="share-social-outline" size={24} color={colors.terraDeep} />}
        <View style={{ flex: 1 }}>
          <Text style={type.bodyBold}>{busy ? "Finding your location…" : "Share my location"}</Text>
          {busy && <Text style={type.sub}>Tap to cancel</Text>}
        </View>
        <Ionicons name={busy ? "close" : "chevron-forward"} size={20} color={colors.muted} />
      </Pressable>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!fallback && <Text selectable style={type.body}>{fallback}</Text>}
    </View>
  );
}

type Panel = "Quick places" | "Map options";

export default function NavigateScreen() {
  const [home, setHome] = useState(getState().profile.homeAddress ?? "");
  const [dest, setDest] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<MapMode>("walking");
  const transit = mode === "transit";
  const [provider, setProvider] = useState<MapsProvider>(providers[0]);
  const [message, setMessage] = useState("");
  const { ask, handle, card, cancel } = useMapReview();
  const walking = mode === "walking";
  const [panel, setPanel] = useState<Panel | null>(null);
  const field = useRef<TextInput>(null);
  const scroll = useRef<ScrollView>(null);

  const review = useCallback((maps: MapsProvider, value: string, travel: MapMode, find = false) => {
    const place = value.trim();
    const search = find || isPlaceSearch(place);
    const spokenPlace = place === getState().profile.homeAddress ? "your saved home" : place;
    const label = travel === "driving" ? "Driving" : travel === "transit" ? "Transit" : "Walking";
    setMessage("");
    scroll.current?.scrollTo({ y: 0, animated: false });
    try {
      ask({
        provider: maps,
        summary: !place ? "Open Google Maps" : search ? "Search for " + spokenPlace : label + " directions to " + spokenPlace,
        detail: !place ? "Your location settings in Google Maps apply."
          : "I’ll share " + (search ? "this search" : "only the destination") + " with " + maps + ".",
        url: place ? mapLink(maps, place, travel, find) : googleMap,
      });
    } catch {
      const problem = "I couldn’t use that address. Try a shorter place name and city.";
      speak(problem, {private:true});
      setMessage(problem);
    }
  }, [ask]);

  const receive = useCallback((request: NonNullable<ReturnType<typeof takeNavigationRequest>>) => {
    const { destination, mode, google } = request;
    const provider = google ? "Google Maps" : providers[0];
    const address = getState().profile.homeAddress ?? "";
    const value = isHome(destination) ? address : destination.trim();
    setMode(mode);
    setPanel(null);
    setProvider(provider);
    setDest(value);
    setEditing(isHome(destination) && !address);
    setDraft(address);
    setMessage("");
    scroll.current?.scrollTo({ y: 0 });
    if (isHome(destination) && !address) {
      speak("Home is not saved. Say home address followed by your full address.");
    } else if (google && (value || google === "map")) {
      review("Google Maps", value, mode, google === "search");
    } else if (mode === "walking" && wantsNearestPharmacy(destination)) {
      prepareWalk("nearest pharmacy", provider);
      router.push("/walk");
    } else if (mode === "transit") speak(transitPrompt(destination, provider));
    else if (google) speak("Where would you like to go? Say destination, then the address.");
  }, [review]);

  useFocusEffect(useCallback(() => {
    const request = takeNavigationRequest();
    if (request) receive(request);
  }, [receive]));

  function editHome() {
    speak("Say home address followed by a full address, then say save home to confirm.");
    setDraft(home);
    setEditing(true);
    setPanel(null);
    setMessage("");
    scroll.current?.scrollTo({ y: 0 });
  }

  function saveHome(value: string | null) {
    const address = value?.trim() ?? "";
    if (value !== null && (!address || isHome(address) || isPlaceSearch(address))) {
      speak("Enter a specific address, including your town or city.");
      setMessage("Enter a specific address, including your town or city.");
      return;
    }
    setState((s) => ({ profile: { ...s.profile, homeAddress: address || undefined } }));
    setHome(address);
    setDest(address);
    setEditing(false);
    setMessage("");
    Keyboard.dismiss();
    speak(address ? "Home saved on this phone." + (transit ? " " + transitPrompt("home", provider) : "") : "Home removed.");
  }

  function selectMode(next: MapMode, value = dest) {
    const maps = next === "transit" && !supportsTransit(provider) ? providers[0] : provider;
    setProvider(maps);
    setMode(next);
    setPanel(null);
    setMessage("");
    Keyboard.dismiss();
    if (isHome(value) && !home) return editHome();
    setDest(isHome(value) ? home : value);
    speak(next === "transit" ? transitPrompt(value === home && home ? "home" : value, maps)
      : next === "driving" ? "Driving selected. Say open " + maps + " to review your destination."
      : "Walking selected. Say plan a walk.");
  }

  function openMaps(preview = false, maps = provider) {
    const command = requestedGoogleMaps(dest);
    if (command) return receive(command);
    if (isHome(dest) && !home) return editHome();
    const value = isHome(dest) ? home : dest.trim();
    if (isHome(dest)) setDest(value);
    if (!value && walking && !preview && maps === "Google Maps") return review(maps, "", mode);
    if (!value || (transit && !preview && isPlaceSearch(value))) {
      const prompt = transit && !preview ? transitPrompt(value, maps) : "Enter a destination or choose a shortcut below.";
      speak(prompt);
      setMessage(prompt);
      field.current?.focus();
      scroll.current?.scrollTo({ y: 0 });
      return;
    }
    Keyboard.dismiss();
    if (preview) {
      setMode("walking");
      prepareWalk(wantsNearestPharmacy(value) ? "nearest pharmacy" : value, maps);
      router.push("/walk");
    } else review(maps, value, mode);
  }

  function selectDestination(value: string, title?: string) {
    if (isHome(value) && !home) return editHome();
    setDest(isHome(value) ? home : value);
    setPanel(null);
    scroll.current?.scrollTo({ y: 0 });
    setMessage("");
    Keyboard.dismiss();
    speak(transit ? transitPrompt(title || value, provider)
      : walking ? (title || value) + " selected. Say plan a walk or open " + provider + "."
      : "Say open " + provider + " to review driving directions.");
  }

  useGuidanceCommands(text => {
    if (handle(text)) return true;
    const google = requestedGoogleMaps(text);
    if (google) {
      if (google.google === "map" && !editing && dest.trim()) {
        setProvider("Google Maps");
        openMaps(false, "Google Maps");
      } else receive(google);
      return true;
    }
    if (editing) {
      const address = text.match(/^(?:my )?(?:home )?address(?: is)? (.+)$/i);
      if (address) {
        setDraft(address[1]);
        speak("Address entered. Say save home to confirm or cancel to discard.");
      } else if (/^save home$/i.test(text)) saveHome(draft);
      else if (/^(?:cancel|go back)$/i.test(text)) { setEditing(false); setMessage(""); speak("Edit cancelled."); }
      else return false;
      return true;
    }
    if (wantsNearestPharmacy(text)) {
      setMode("walking");
      setPanel(null);
      setDest("nearest pharmacy");
      setMessage("");
      prepareWalk("nearest pharmacy", provider);
      router.push("/walk");
      return true;
    }
    if (walking && /^(?:open |show |list )?(?:quick places|shortcuts)$/i.test(text)) {
      setPanel("Quick places");
      speak("Choose home, pharmacy, bus stop, groceries, park or hospital.");
      return true;
    }
    if (/^(?:open |show |list )?map options$/i.test(text)) {
      setPanel("Map options");
      speak("Choose " + providers.filter(name => !transit || supportsTransit(name)).join(" or ") + ".");
      return true;
    }
    if (panel && /^(?:close|hide|collapse)(?: quick places| map options| shortcuts)?$/i.test(text)) {
      setPanel(null);
      speak(panel + " closed.");
      return true;
    }
    const requested = requestedTransit(text);
    if (requested !== null) { selectMode("transit", requested || dest); return true; }
    if (/^(?:walk|walking|walking mode|on foot)$/i.test(text)) { selectMode("walking"); return true; }
    if (/^(?:drive|driving|driving mode|by car)$/i.test(text)) { selectMode("driving"); return true; }
    const external = text.match(/^(use|open) (apple maps|google maps|yandex(?: maps)?)$/i);
    if (external) {
      const maps = providers.find(p => external[2].toLowerCase().startsWith(p.toLowerCase()));
      if (!maps || (transit && !supportsTransit(maps))) {
        speak("That map isn’t available here. Say use " + providers[0] + ".");
      } else {
        setProvider(maps);
        if (external[1].toLowerCase() === "open") openMaps(false, maps);
        else speak(transit ? transitPrompt(dest === home && home ? "home" : dest, maps)
          : maps + " selected. Say open " + maps + " to share this destination, or plan a walk.");
      }
      return true;
    }
    if (!walking) {
      if (/^(?:repeat|where to|what can i say|plan (?:a )?route|open maps|start navigation)$/i.test(text)) {
        speak(transit ? transitPrompt(dest === home && home ? "home" : dest, provider)
          : "Say destination, then an address, or say open " + provider + " for driving directions.");
        return true;
      }
    }
    if (!walking && startsGuidance(text)) { openMaps(); return true; }
    if (startsGuidance(text) || /^(?:plan (?:a |my |the )?(?:walk|route)|preview (?:the )?(?:walk|route)|start (?:navigation|guidance))$/i.test(text)) {
      openMaps(true);
      return true;
    }
    if (/^(?:set|edit|change) (?:my )?home(?: address)?$/i.test(text)) { editHome(); return true; }
    if (/^(?:repeat|where to|what can i say)$/i.test(text)) {
      speak(dest ? "Say plan a walk, or say destination followed by another place." : "Say destination followed by a place, or say pharmacy, bus stop, park, groceries or hospital.");
      return true;
    }
    if (/^(?:open maps|open map app)$/i.test(text)) {
      speak("Say open " + provider + " to share this destination, or plan a walk.");
      return true;
    }
    const shortcut = shortcuts.find(item => (item.query !== "home" || panel === "Quick places") && text.toLowerCase() === item.title.toLowerCase());
    const value = text.match(/^(?:(?:set |change )?(?:my )?destination(?: is| to)?|i want to go to) (.+)$/i)?.[1]
      || shortcut?.query || requestedDestination(text);
    if (!value) return false;
    selectDestination(value, shortcut?.title);
    return true;
  });

  const action = isHome(dest) && !home ? "Set home address" : "Open " + provider;
  const mapAction = (
    <Pressable accessibilityRole="button" accessibilityLabel={action}
      onPress={() => openMaps()} style={({ pressed }) => [styles.action, walking && styles.external, pressed && styles.pressed]}>
      <Ionicons name={transit ? "bus" : "navigate-outline"} size={23} color={walking ? colors.terraDeep : colors.white} />
      <Text style={[type.button, { flexShrink: 1, color: walking ? colors.terraDeep : colors.white }]}>{action}</Text>
      <Ionicons name="open-outline" color={walking ? colors.terraDeep : colors.white} size={20} />
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScreenHeader title="Navigate" onBack={card ? cancel : () => router.canGoBack() ? router.back() : router.replace("/home")} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {card ?? <>
          <View style={styles.hero}>
            <RouteArt />
            <Text accessibilityRole="header" style={styles.heading}>{editing ? "Home" : "Where to?"}</Text>
            <View style={styles.field}>
              <Ionicons name={editing ? "home-outline" : "location-outline"} color={colors.terraDeep} size={24} />
              <TextInput
                ref={field}
                accessibilityLabel={editing ? "Home address" : "Destination"}
                placeholder={editing ? "Street, city" : "Place or address"}
                placeholderTextColor={colors.muted}
                value={editing ? draft : dest}
                onChangeText={(text) => { setMessage(""); if (editing) setDraft(text); else setDest(text); }}
                onSubmitEditing={() => editing ? saveHome(draft) : openMaps(walking)}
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
            {(editing || !walking) && <Text style={styles.caption}>
              {editing ? "Saved on this device. Anyone using this profile can see the address."
                : "Open " + provider + " to review " + (transit ? "transit" : "driving") + " directions."}
            </Text>}
          </View>
          {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
          {editing ? (
            <>
              <Pressable accessibilityRole="button" onPress={() => saveHome(draft)} style={styles.action}>
                <Text style={type.button}>Save home</Text>
              </Pressable>
              {!!home && <Pressable accessibilityRole="button" onPress={() => saveHome(null)} style={styles.link}>
                <Text style={[type.bodyBold, { color: colors.rose }]}>Remove saved home</Text>
              </Pressable>}
              <Pressable accessibilityRole="button" onPress={() => { setEditing(false); setMessage(""); }} style={styles.link}>
                <Text style={type.bodyBold}>Cancel</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.providers}>
                {(["walking", "transit", "driving"] as const).map(item => (
                  <Pressable key={item} accessibilityRole="button" accessibilityLabel={item === "transit" ? "Transit" : item === "driving" ? "Driving" : "Walking"} accessibilityState={{ selected: mode === item }}
                    onPress={() => selectMode(item)} style={[styles.provider, mode === item && styles.selected]}>
                    <Text style={[styles.placeLabel, mode === item && { color: colors.terraDeep }]}>
                      {item === "transit" ? "Transit" : item === "driving" ? "Driving" : "Walking"}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {!walking ? mapAction : <>
                <Pressable accessibilityRole="button" accessibilityLabel="Plan a walk"
                  onPress={() => openMaps(true)} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
                  <Ionicons name="footsteps" size={23} color={colors.white} />
                  <Text style={[type.button, { flexShrink: 1 }]}>Plan a walk</Text>
                  <Ionicons name="arrow-forward" color={colors.white} size={20} />
                </Pressable>
                {mapAction}
                <Disclosure title="Quick places" icon="location-outline" scroll={scroll} open={panel === "Quick places"}
                  onToggle={() => setPanel(panel === "Quick places" ? null : "Quick places")}>
                  <View style={styles.grid}>
                    {shortcuts.map(({ title, query, icon, fg, bg }) => {
                      const value = query === "home" ? home : query;
                      const selected = !!value && (dest.trim().toLowerCase() === value.toLowerCase() ||
                        (query !== "home" && dest.trim().toLowerCase() === title.toLowerCase()));
                      return (
                        <Pressable
                          key={title} accessibilityRole="button" accessibilityState={{ selected }}
                          accessibilityLabel={query === "home" && !home ? "Set home address" : title}
                          onPress={() => selectDestination(query, title)}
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
                  {!!home && <Pressable accessibilityRole="button" onPress={editHome} style={styles.link}>
                    <Text style={[type.bodyBold, { color: colors.terraDeep }]}>Edit home</Text>
                  </Pressable>}
                </Disclosure>
              </>}
              {(!transit || providers.filter(supportsTransit).length > 1) &&
                <Disclosure title="Map options" icon="navigate-outline" scroll={scroll} open={panel === "Map options"}
                  onToggle={() => setPanel(panel === "Map options" ? null : "Map options")}>
                  <View style={styles.providers}>
                    {providers.filter(name => !transit || supportsTransit(name)).map(name => (
                      <Pressable key={name} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: provider === name }}
                        onPress={() => { setProvider(name); setMessage(""); }}
                        style={[styles.provider, name === provider && styles.selected]}>
                        <Text style={[styles.placeLabel, name === provider && { color: colors.terraDeep }]}>{name}</Text>
                      </Pressable>
                    ))}
                  </View>
                </Disclosure>}
              <ShareLocation />
            </>
          )}
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: space.screen, paddingTop: 6, paddingBottom: 28, gap: 12, maxWidth: 620, width: "100%", alignSelf: "center" },
  hero: { borderRadius: radius.card, padding: 18, backgroundColor: colors.sage, gap: 12, overflow: "hidden" },
  art: { position: "absolute", right: 0, top: 0 },
  heading: { ...type.h2, color: colors.white, alignSelf: "flex-start", backgroundColor: colors.sage },
  field: { backgroundColor: colors.card, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12 },
  input: { ...type.body, flex: 1, minHeight: 55, paddingRight: 6 },
  clear: { minHeight: 48, minWidth: 44, alignItems: "center", justifyContent: "center" },
  caption: { ...type.sub, color: colors.white },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  place: {
    flexBasis: 98, flexGrow: 1, alignItems: "center", gap: 6, paddingVertical: 11,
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
  share: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius.chip, backgroundColor: colors.card, padding: 15, borderWidth: 1, borderColor: colors.cardBorder, minHeight: 58 },
  link: { alignItems: "center", justifyContent: "center", minHeight: 44 },
  pressed: { opacity: 0.75 },
  error: { ...type.body, color: colors.rose, paddingVertical: 6 },
});
