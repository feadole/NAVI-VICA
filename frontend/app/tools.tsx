import React from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Row, ScreenHeader } from "../components/ui";
import { colors, space } from "../theme";

const tools = [
  ["Chat", "Speak or type in the same conversation", "chatbubble-ellipses", "/chat"],
  ["Read text", "Scan, enlarge or listen to text", "book", "/read"],
  ["Care organizer", "Notes, appointments, health card and symptoms", "calendar-outline", "/care"],
  ["Communication", "Live captions, large messages and spoken phrases", "chatbubbles-outline", "/communication"],
  ["Safety", "Check-in timer and suspicious messages", "shield-checkmark-outline", "/safety"],
  ["Account", "Personalize VICA, switch accounts or sign out", "person-circle", "/account"],
  ["Settings", "Text size, speech, language and vibration", "settings", "/settings"],
  ["NAVI-BI", "Try the companion’s face, captions and vibration", "hardware-chip-outline", "/navi-bi"],
  ["Navigate", "Find a place or get walking directions", "navigate", "/navigate"],
  ["Look around", "Describe, magnify or read a scene", "scan", "/detect"],
  ["Distance", "Measure a surface with a supported depth sensor", "resize-outline", "/distance"],
  ["Medicines", "View reminders and mark doses", "medkit", "/meds"],
  ["My health", "Record pulse and blood pressure", "heart", "/health"],
  ["Family view", "Review the entries on this phone", "people", "/family"],
  ["Personalize", "Set a name and favorite tool", "person", "/setup"],
  ["SOS", "Open emergency and contact options", "call", "/sos"],
] as const;

export default function Tools() {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <ScreenHeader title="All tools" onBack={() => router.canGoBack()?router.back():router.replace("/home")} />
      <ScrollView contentContainerStyle={{ padding: space.screen, gap: 10 }}>
        {tools.map(([title, subtitle, icon, path]) => (
          <Row key={path} title={title} subtitle={subtitle}
            icon={<Ionicons name={icon} size={22} color={path === "/sos" ? colors.rose : colors.cyan} />}
            right={<View><Ionicons name="chevron-forward" color={colors.muted} size={18} /></View>}
            onPress={() => router.navigate(path)} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
