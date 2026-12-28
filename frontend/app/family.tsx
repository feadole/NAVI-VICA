import React, { useEffect, useState } from "react";
import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { colors, space, type } from "../theme";
import { Card, IconChip, Row, ScreenHeader, SectionLabel } from "../components/ui";
import { HeartPulseIcon, AlarmIcon, BellIcon, GaugeIcon, PhoneIcon, ChevronRightIcon } from "../components/icons";
import { getState, subscribe } from "../lib/store";
import { latestReadings, readingTime } from "../lib/health";

export default function FamilyScreen() {
  const [state, setAppState] = useState(getState);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const off = subscribe(setAppState);
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => { off(); clearInterval(timer); };
  }, []);
  const { profile, medicines, contacts, events } = state;
  const { pulse, sys, dia, pulseAt, pressureAt } = latestReadings(state);
  const today = new Date(now).toDateString();
  const taken = medicines.filter(m => m.lastTaken && new Date(m.lastTaken).toDateString() === today).length;
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const checks = events.filter(e => e.kind === "fall_suspected" && e.at >= weekAgo).length;
  const name = profile.name.trim();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScreenHeader title="Family view" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: space.screen, paddingTop: 8, gap: space.gap }}>
        <Card style={{ padding: 18, gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <IconChip size={54} bg={colors.terraSoft}>
              <Text style={{ ...type.h3, color: colors.terraDeep }}>{name.charAt(0).toUpperCase() || "V"}</Text>
            </IconChip>
            <View style={{ flex: 1 }}>
              <Text style={type.label}>On this device</Text>
              <Text style={type.h3}>{name || "Your summary"}</Text>
            </View>
          </View>
          <Text style={type.body}>Review this phone’s entries together. Family members do not receive live updates or location data from this view.</Text>
        </Card>
        <SectionLabel style={{ marginTop: 8 }}>Latest entries</SectionLabel>
        <Row icon={<HeartPulseIcon color={colors.rose} />} iconBg={colors.redSoft}
          title={pulse == null ? "Pulse" : `Pulse · ${pulse} bpm`} subtitle={readingTime(pulseAt)}
          onPress={() => router.navigate("/health")} right={<ChevronRightIcon color={colors.muted} />} />
        <Row icon={<GaugeIcon color={colors.purple} />} iconBg={colors.purpleSoft}
          title={sys == null ? "Blood pressure" : `Blood pressure · ${sys}/${dia} mmHg`} subtitle={readingTime(pressureAt)}
          onPress={() => router.navigate("/health")} right={<ChevronRightIcon color={colors.muted} />} />
        <Row icon={<AlarmIcon color={colors.amber} />} iconBg={colors.amberSoft}
          title="Medicines today"
          subtitle={medicines.length ? `${taken} of ${medicines.length} marked taken` : "No medicines saved"}
          onPress={() => router.navigate("/meds")} right={<ChevronRightIcon color={colors.muted} />} />
        <Row icon={<BellIcon color={colors.terraDeep} />} iconBg={colors.terraSoft}
          title="Motion check-ins" subtitle={`${checks} recorded in the last 7 days. A jolt can trigger a check without a fall.`} />
        <Row icon={<PhoneIcon color={colors.green} />} iconBg={colors.greenSoft}
          title="Emergency contacts" subtitle={`${contacts.length} saved on this device`}
          onPress={() => router.navigate("/sos")} right={<ChevronRightIcon color={colors.muted} />} />
      </ScrollView>
    </SafeAreaView>
  );
}
