import React, { useCallback, useRef, useState } from "react";
import { AppState, BackHandler, Keyboard, Linking, Platform, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { mapReviewCommand, validMapUrl, type MapsProvider } from "../lib/directions";
import { speak } from "../lib/speech";
import { colors, type } from "../theme";
import { Card, PillButton } from "./ui";

type Review = {
  provider: MapsProvider;
  summary: string;
  detail: string;
  url: string;
};
const announce = (line: string) => speak(line, { force: true, private: true });
const prompt = (item: Review) => item.summary + ". " + item.detail + " Say “confirm map” or “cancel”.";

// Keep the exact destination under review in memory only. A map link can
// contain a saved address or the starting pin of a planned walk.
export function useMapReview() {
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState("");
  const opening = useRef(false);
  const pending = useRef<Review | null>(null);

  const clear = useCallback(() => {
    pending.current = null;
    setReview(null);
    setError("");
  }, []);
  const cancel = useCallback(() => {
    clear();
    announce("Cancelled. I haven’t shared the route.");
  }, [clear]);
  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!pending.current) return false;
      cancel();
      return true;
    });
    const visibility = AppState.addEventListener("change", state => {
      if (state === "background") clear();
    });
    return () => { back.remove(); visibility.remove(); clear(); };
  }, [clear, cancel]));

  const ask = useCallback((item: Review) => {
    if (!validMapUrl(item.provider, item.url)) throw new Error("Please shorten the address.");
    Keyboard.dismiss();
    pending.current = item;
    setReview(item);
    setError("");
    announce(prompt(item));
  }, []);

  async function confirm(here: boolean) {
    const item = pending.current;
    if (!item || opening.current) return;
    opening.current = true;
    try {
      if (Platform.OS !== "web") {
        await Linking.openURL(item.url);
      } else if (here) {
        // Speech is not a trusted browser gesture. Confirmed voice commands
        // use ordinary navigation, so a popup blocker cannot swallow them.
        window.location.assign(item.url);
      } else {
        const tab = window.open("about:blank", "_blank");
        if (!tab) throw new Error();
        try {
          tab.opener = null;
          tab.location.replace(item.url);
        } catch (reason) {
          tab.close();
          throw reason;
        }
      }
      clear();
    } catch {
      if (pending.current !== item) return;
      const message = Platform.OS === "web" && !here
        ? "The browser blocked a new tab. Say “open here” to leave VICA, or cancel."
        : "I couldn’t open " + item.provider + ". Check your connection or choose another map.";
      setError(message);
      announce(message);
    } finally { opening.current = false; }
  }

  function handle(text: string) {
    if (!pending.current) return false;
    switch (mapReviewCommand(text)) {
      case "confirm": void confirm(true); break;
      case "cancel": cancel(); break;
      case "repeat": announce(error || prompt(pending.current)); break;
      default: clear(); return false;
    }
    return true;
  }

  const card = review && (
    <View style={{gap:14}}>
      <Card style={{padding:18,gap:12}}>
        <Text style={type.h2} accessibilityRole="header">{review.provider}</Text>
        <Text accessibilityLiveRegion="polite" style={type.bodyBold}>{review.summary}</Text>
        <Text style={type.body}>{review.detail}</Text>
        {!!error && <Text style={[type.bodyBold,{color:colors.rose}]} accessibilityRole="alert">{error}</Text>}
        <PillButton label={error && Platform.OS === "web" ? "Open here" : "Confirm map"}
          icon={<Ionicons name="open-outline" size={20} color={colors.white}/>}
          onPress={() => void confirm(!!error)} />
        <PillButton kind="outline" label="Cancel" onPress={cancel} />
      </Card>
    </View>
  );
  return { ask, handle, card, cancel };
}
