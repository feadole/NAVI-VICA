import React from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Row, ScreenHeader } from "../components/ui";
import { colors, space } from "../theme";

const tools = [
  ["Navigate", "Find a place or get walking directions", "navigate", "/navigate"],
  ["Look around", "Magnify details with the camera", "scan", "/detect"],
  ["Talk to VICA", "Speak or review a request", "mic", "/listen"],
  ["Chat", "Type a question or command", "chatbubble-ellipses", "/chat"],
  ["Medicines", "View reminders and mark doses", "medkit", "/meds"],
  ["My health", "Record pulse and blood pressure", "heart", "/health"],
  ["Family view", "Review the entries on this phone", "people", "/family"],
  ["Personalize", "Set a name and favorite tool", "person", "/setup"],
  ["Settings", "Change voice, text and contacts", "settings", "/settings"],
  ["SOS", "Open emergency and contact options", "call", "/sos"],
] as const;

export default function Tools() {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <ScreenHeader title="All tools" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: space.screen, gap: 10 }}>
        {tools.map(([title, subtitle, icon, path]) => (
          <Row key={path} title={title} subtitle={subtitle}
            icon={<Ionicons name={icon} size={22} color={path === "/sos" ? colors.red : colors.terra} />}
            right={<View><Ionicons name="chevron-forward" color={colors.muted} size={18} /></View>}
            onPress={() => router.navigate(path)} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
