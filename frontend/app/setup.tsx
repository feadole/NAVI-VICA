import React, { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Card, PillButton, Row, ScreenHeader, SectionLabel } from "../components/ui";
import { actions } from "../lib/actions";
import { getState, setState } from "../lib/store";
import { colors, radius, space, type } from "../theme";

export default function Personalize() {
  const { profile } = getState();
  const [name, setName] = useState(profile.name);
  const [choice, setChoice] = useState(profile.firstTool ?? actions[0].path);
  const back = () => router.canGoBack() ? router.back() : router.replace("/home");
  function save() {
    setState(s => ({ profile: { ...s.profile, name: name.trim(), firstTool: choice, setupDone: true } }));
    back();
  }

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScreenHeader title="Personalize" onBack={back} />
      <ScrollView contentContainerStyle={{ padding: space.screen, gap: 16 }}
        keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Card style={{ padding: 18, gap: 12 }}>
          <Text style={type.h3}>What should I call you?</Text>
          <TextInput value={name} onChangeText={setName} placeholder="First name (optional)"
            placeholderTextColor={colors.muted} maxLength={40} accessibilityLabel="First name"
            autoCapitalize="words" returnKeyType="done"
            style={{ ...type.body, paddingHorizontal: 15, minHeight: 54, backgroundColor: colors.bg,
              borderColor: colors.fieldBorder, borderWidth: 1, borderRadius: radius.chip }} />
          <Text style={type.sub}>Your greeting and preferences stay on this device.</Text>
        </Card>
        <SectionLabel>First quick action on Home</SectionLabel>
        <View style={{ gap: 9 }}>
          {actions.map(action => (
            <Row key={action.path} title={action.label} onPress={() => setChoice(action.path)}
              iconBg={action.bg} icon={<Ionicons name={action.icon} size={22} color={action.color} />}
              selected={action.path === choice}
              right={<Ionicons name={action.path === choice ? "checkmark-circle" : "ellipse-outline"}
                color={action.path === choice ? colors.terra : colors.faint} size={24} />} />
          ))}
        </View>
        <PillButton label="Save preferences" onPress={save} />
      </ScrollView>
    </SafeAreaView>
  );
}
