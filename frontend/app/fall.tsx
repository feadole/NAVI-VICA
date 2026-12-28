import React, { useEffect } from "react";
import { View, Text, ScrollView, Vibration } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { colors, space, type } from "../theme";
import { PillButton, IconChip } from "../components/ui";
import { BellIcon, PhoneIcon } from "../components/icons";
import { logEvent } from "../lib/store";
import { speak, stop } from "../lib/speech";

function dismiss() {
  if (router.canGoBack()) router.back();
  else router.replace("/home");
}

export default function FallScreen() {
  useEffect(() => {
    Vibration.vibrate(500);
    speak("Your phone moved suddenly. Are you okay? Tap Get help to choose a call or message. No one has been contacted.");
    return () => { Vibration.cancel(); stop(); };
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{
        padding: space.screen, flexGrow: 1, justifyContent: "center", gap: space.gapLg,
      }}>
        <View style={{ alignItems: "center", gap: space.gapLg, marginBottom: 10 }}>
          <IconChip size={120} bg={colors.redSoft}>
            <BellIcon size={56} color={colors.rose} />
          </IconChip>
          <Text style={type.label}>Motion check-in</Text>
          <Text accessibilityRole="header" style={{ ...type.big, textAlign: "center" }}>Are you okay?</Text>
          <Text style={{ ...type.body, textAlign: "center" }}>Your phone moved suddenly. If you need assistance, choose a call or message in Get help.</Text>
          <Text style={{ ...type.bodyBold, textAlign: "center" }}>No one has been contacted.</Text>
        </View>

        <PillButton label="Get help" kind="red" height={66} icon={<PhoneIcon color={colors.white} />}
          onPress={() => router.replace("/sos")} />
        <PillButton label="I’m okay" kind="outline" height={60}
          onPress={() => { logEvent("fall_ok"); dismiss(); }} />
        <Text style={{ ...type.sub, textAlign: "center" }}>In an emergency, call your local emergency number directly.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
