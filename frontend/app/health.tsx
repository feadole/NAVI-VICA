import React, { useEffect, useState, useRef } from "react";
import { View, Text, TextInput, ScrollView, StyleSheet, Keyboard } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { colors, font, radius, space, type } from "../theme";
import { Card, IconChip, PillButton, Row, ScreenHeader } from "../components/ui";
import { HeartPulseIcon, GaugeIcon, BraceletIcon, ChevronRightIcon, PlusIcon } from "../components/icons";
import { Disclosure } from "../components/Disclosure";
import { getState, subscribe } from "../lib/store";
import { latestReadings, readingTime, record } from "../lib/health";

function fieldValue(text: string) {
  const clean = text.trim();
  if (!clean) return undefined;
  return /^\d{1,3}$/.test(clean) ? Number(clean) : NaN;
}

function ReadingField({ label, hint, value, onChange }: {
  label: string; hint: string; value: string; onChange: (text: string) => void;
}) {
  return (
    <View style={{ flex: 1, minWidth: 75, gap: 6 }}>
      <Text style={{ ...type.sub, fontFamily: font.bodyBold }}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} keyboardType="number-pad"
        accessibilityLabel={hint} placeholder="—" placeholderTextColor={colors.muted}
        returnKeyType="done" style={styles.field} />
    </View>
  );
}

export default function HealthScreen() {
  const { add } = useLocalSearchParams<{add?:string}>();
  const [section, setSection] = useState(add==="1"?"add":"");
  const scroll = useRef<ScrollView>(null);
  useEffect(()=>{
    if (add==="1") {
      setSection("add");
      router.setParams({add:undefined});
    }
  },[add]);
  const [state, setAppState] = useState(getState);
  const [pulseIn, setPulseIn] = useState("");
  const [sysIn, setSysIn] = useState("");
  const [diaIn, setDiaIn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => subscribe(setAppState), []);

  const { pulse, sys, dia, pulseAt, pressureAt } = latestReadings(state);
  const pulses = state.vitalsLog.flatMap(v =>
    v.source === "manual" && v.pulse != null ? [v.pulse] : []
  ).slice(-7);
  const highest = Math.max(...pulses, 1);

  function saveReading() {
    Keyboard.dismiss();
    const message = record({
      pulse: fieldValue(pulseIn), sys: fieldValue(sysIn), dia: fieldValue(diaIn),
    });
    setSaved(!message);
    setError(message);
    if (!message) {
      setPulseIn(""); setSysIn(""); setDiaIn("");
      setSection("");
      scroll.current?.scrollTo({y:0,animated:false});
    }
  }

  function edit(update: (value: string) => void) {
    return (value: string) => {
      setSaved(false); setError(null); update(value);
    };
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScreenHeader title="My health" onBack={() => router.canGoBack()?router.back():router.replace("/home")} />
      <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets>
        <Card style={styles.card}>
          <View style={styles.row}>
            <IconChip bg={colors.redSoft} size={46}>
              <HeartPulseIcon size={25} color={colors.rose} />
            </IconChip>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyBold}>Pulse</Text>
              <Text style={type.sub}>{readingTime(pulseAt)}</Text>
            </View>
            <View style={styles.value}>
              <Text style={type.h2}>{pulse ?? "—"}</Text>
              <Text style={type.sub}>bpm</Text>
            </View>
          </View>
          <View style={[styles.row, styles.divider]}>
            <IconChip bg={colors.purpleSoft} size={46}>
              <GaugeIcon size={25} color={colors.purple} />
            </IconChip>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyBold}>Blood pressure</Text>
              <Text style={type.sub}>{readingTime(pressureAt)}</Text>
            </View>
            <View style={styles.value}>
              <Text style={type.h2}>{sys != null ? `${sys}/${dia}` : "—"}</Text>
              <Text style={type.sub}>mmHg</Text>
            </View>
          </View>
        </Card>

        <Disclosure title="Add a reading" icon="add" scroll={scroll} open={section==="add"}
          onToggle={()=>{setSaved(false);setSection(section==="add"?"":"add");}}>
          <Text style={type.sub}>Enter your pulse, blood pressure or both from your own device.</Text>
          <View style={styles.fields}>
            <ReadingField label="Pulse" hint="Pulse in beats per minute" value={pulseIn} onChange={edit(setPulseIn)} />
            <ReadingField label="Top" hint="Systolic blood pressure" value={sysIn} onChange={edit(setSysIn)} />
            <ReadingField label="Bottom" hint="Diastolic blood pressure" value={diaIn} onChange={edit(setDiaIn)} />
          </View>
          {error ? <Text accessibilityRole="alert" style={[type.body, { color: colors.rose }]}>{error}</Text> : null}
          <PillButton label="Save reading" height={54} icon={<PlusIcon size={20} color={colors.white} />}
            onPress={saveReading} />
        </Disclosure>
        {saved ? <Text accessibilityLiveRegion="polite" style={[type.bodyBold, { color: colors.greenDeep }]}>Reading added to your log.</Text> : null}
        <Row title="Reading history"
          icon={<BraceletIcon color={colors.terraDeep} />} iconBg={colors.terraSoft}
          onPress={() => router.push("/pair")} right={<ChevronRightIcon color={colors.muted} />} />
        {pulses.length > 1 && <Disclosure title="Pulse trend" icon="pulse" scroll={scroll}
          open={section==="trend"} onToggle={()=>setSection(section==="trend"?"":"trend")}>
            <View accessible accessibilityLabel={`Pulse readings from oldest to newest, ${pulses.join(", ")} beats per minute`}>
              <View style={styles.bars}>
                {pulses.map((value, i) => (
                  <View key={i} style={{ alignItems: "center", flex: 1, gap: 5 }}>
                    <Text style={type.sub}>{value}</Text>
                    <View style={{
                      backgroundColor: i === pulses.length - 1 ? colors.terra : colors.terraSoft,
                      height: (value / highest) * 40, width: "100%", borderRadius: 6,
                    }} />
                  </View>
                ))}
              </View>
              <Text style={[type.sub, { marginTop: 6 }]}>Last {pulses.length} entries, oldest first</Text>
            </View>
        </Disclosure>}
        <Text style={type.sub}>
          Manual entries only. VICA cannot diagnose illness or monitor you between readings.
        </Text>
        {state.vitalsLog.some(v => !v.source) ? (
          <Text style={type.sub}>Older entries are hidden because they may include simulated readings.</Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.screen, paddingTop: 8, gap: space.gapLg },
  card: { padding: 16, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  value: { alignItems: "flex-end", maxWidth: "48%" },
  divider: { borderTopWidth: 1, borderTopColor: colors.cardBorder, paddingTop: 16 },
  bars: { flexDirection: "row", gap: 5, alignItems: "flex-end" },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  field: {
    minHeight: 52, borderRadius: radius.chip, borderWidth: 1, borderColor: colors.fieldBorder,
    backgroundColor: colors.bg, paddingHorizontal: 10, fontFamily: font.body, fontSize: 18, color: colors.ink,
  },
});
