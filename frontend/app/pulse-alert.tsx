import React, { useEffect } from "react";
import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { colors, space, type } from "../theme";
import { IconChip, PillButton } from "../components/ui";
import { GaugeIcon, HeartPulseIcon, PhoneIcon } from "../components/icons";
import { speak, stop } from "../lib/speech";
import { latestReadings } from "../lib/health";
import { getState } from "../lib/store";

export default function PulseAlertScreen() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const isBp = kind === "bp-high";
  const { pulse, sys, dia } = latestReadings(getState());
  const value = isBp ? (sys != null ? `${sys}/${dia} mmHg` : "") : pulse != null ? `${pulse} bpm` : "";

  useEffect(() => {
    speak("Please check your reading. If you need help, tap Get help. No one has been contacted.");
    return () => stop();
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{
        flexGrow: 1, justifyContent: "center", padding: space.screen, gap: space.gapLg,
      }}>
        <View style={{ alignItems: "center", gap: space.gapLg, marginBottom: 8 }}>
          <IconChip bg={colors.redSoft} size={112}>
            {isBp ? <GaugeIcon size={56} color={colors.rose} /> : <HeartPulseIcon size={56} color={colors.rose} />}
          </IconChip>
          <Text accessibilityRole="header" style={{ ...type.h2, textAlign: "center" }}>Check your reading</Text>
          {value ? (
            <View style={{ alignItems: "center" }}>
              <Text style={type.sub}>{isBp ? "Blood pressure" : "Pulse"} entered by hand</Text>
              <Text style={type.big}>{value}</Text>
            </View>
          ) : null}
          <Text style={{ ...type.body, textAlign: "center" }}>Check the value on your device. If you feel unwell or have questions, contact a healthcare professional.</Text>
          <Text style={{ ...type.bodyBold, textAlign: "center" }}>No one has been contacted.</Text>
        </View>
        <PillButton label="Get help" kind="red" height={62} icon={<PhoneIcon color={colors.white} />}
          onPress={() => router.replace("/sos")} />
        <PillButton label="Return to health" kind="outline"
          onPress={() => router.dismissTo("/health")} />
        <Text style={{ ...type.sub, textAlign: "center" }}>In an emergency, call your local emergency number directly.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
