import React, { useState } from "react";
import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { colors, space, type } from "../theme";
import { Card, PillButton, Row, ScreenHeader } from "../components/ui";
import { BraceletIcon, CheckIcon, GaugeIcon, HeartPulseIcon } from "../components/icons";

// Display-only examples. No sensor requests, account writes or alert handlers.
const examples = [
  { title: "Pulse bracelet", label: "Pulse", value: "72 bpm", Icon: BraceletIcon },
  { title: "Blood pressure cuff", label: "Blood pressure", value: "120/80 mmHg", Icon: GaugeIcon },
];

export default function PairScreen() {
  const [selected, setSelected] = useState(0);
  const example = examples[selected];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScreenHeader title="Wearable demo" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: space.screen, paddingTop: 10, gap: space.gapLg }}>
        <Card style={{ padding: 22, gap: 12, alignItems: "center" }}>
          <Text style={{ ...type.label, color: colors.purple }}>Simulated reading</Text>
          <View style={{
            height: 110, width: 110, borderRadius: 55, backgroundColor: colors.terraSoft,
            justifyContent: "center", alignItems: "center", borderWidth: 10, borderColor: colors.terraFaintBg,
          }}>
            <example.Icon size={42} color={colors.terraDeep} />
          </View>
          <View accessible accessibilityLiveRegion="polite" style={{ alignItems: "center" }}>
            <Text style={type.body}>{example.label}</Text>
            <Text style={type.big}>{example.value}</Text>
          </View>
        </Card>
        <Text style={type.body}>These examples stay on this screen. VICA cannot connect to a wearable or measure your health in this version.</Text>
        {examples.map(({ title, Icon }, index) => (
          <Row key={title} title={title} icon={<Icon color={colors.purple} />} iconBg={colors.purpleSoft}
            subtitle={selected === index ? "Showing example" : "View example"}
            selected={selected === index} onPress={() => setSelected(index)}
            right={selected === index ? <CheckIcon color={colors.terraDeep} /> : undefined} />
        ))}
        <PillButton label="My health" icon={<HeartPulseIcon color={colors.white} />}
          onPress={() => router.navigate("/health")} />
      </ScrollView>
    </SafeAreaView>
  );
}
