import React, { useCallback, useRef, useState, useSyncExternalStore } from "react";
import {
  Keyboard, Linking, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Location from "expo-location";
import { colors, font, radius, space, type } from "../theme";
import { Card, PillButton, ScreenHeader, SectionLabel } from "../components/ui";
import { getState, setState, subscribe, uid } from "../lib/store";

function dialNumber(phone: string) {
  const clean = phone.replace(/[\s().-]/g, "");
  return /^\+?\d{3,15}$/.test(clean) ? clean : "";
}

export default function SosScreen() {
  const { contacts } = useSyncExternalStore(subscribe, getState);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [formError, setFormError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState<{ message: string; timestamp: number } | null>(null);
  const request = useRef(0);

  // A contact action, cancellation or departure invalidates a pending GPS lookup.
  const cancel = useCallback(() => {
    request.current++;
    setBusy(false); setPin(null); setError("");
  }, []);

  useFocusEffect(useCallback(() => {
    cancel();
    return () => { request.current++; };
  }, [cancel]));

  async function openPhone(raw: string, method: "tel" | "sms") {
    cancel();
    const number = dialNumber(raw);
    if (!number) return setError("Check this contact’s number in Settings.");
    try {
      await Linking.openURL(`${method}:${number}`);
    } catch {
      setError(`Couldn’t open ${method === "tel" ? "the phone" : "Messages"}. Use ${number} on a phone directly.`);
    }
  }

  async function locate() {
    cancel();
    const id = request.current;
    setBusy(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (id !== request.current) return;
      if (!permission.granted) {
        setError("Allow location access in device settings to share a map pin. You can still call or text.");
        return;
      }
      const position = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 15000); }),
      ]);
      if (id !== request.current) return;
      if (!position || Date.now() - position.timestamp > 60000) {
        setError("Couldn’t get a recent location. Try again or tell someone where you are.");
        return;
      }
      const { latitude, longitude } = position.coords;
      setPin({
        message: `I need help. My approximate location is https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`,
        timestamp: position.timestamp,
      });
    } catch {
      if (id === request.current) setError("Location unavailable. Check your GPS or call someone directly.");
    } finally {
      clearTimeout(timer);
      if (id === request.current) setBusy(false);
    }
  }

  async function share() {
    if (!pin || Date.now() - pin.timestamp > 60000) {
      setPin(null);
      setError("This pin has expired. Find your location again before sharing.");
      return;
    }
    setError("");
    try {
      const result = await Share.share({ message: pin.message });
      if (result.action !== Share.dismissedAction) setPin(null);
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError("Couldn’t open sharing. Copy the map link below to send it yourself.");
    }
  }

  function addPerson() {
    const number = dialNumber(phone);
    if (!name.trim() || !number) return setFormError("Enter a name and a valid phone number.");
    if (contacts.some(c => dialNumber(c.phone) === number)) return setFormError("That number is already saved.");
    Keyboard.dismiss();
    setState(s => ({ contacts: [...s.contacts, { id: uid(), name: name.trim(), phone: number }] }));
    setName(""); setPhone(""); setFormError("");
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScreenHeader title="Get help" onBack={() => router.canGoBack() ? router.back() : router.replace("/home")} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Card style={[styles.card, { backgroundColor: colors.redFaint, borderColor: colors.redSoft }]}>
          <PillButton label="Call 112" kind="red" height={64}
            icon={<Ionicons name="call" size={24} color={colors.white} />}
            onPress={() => openPhone("112", "tel")} />
          <Text style={{ ...type.body, textAlign: "center" }}>Use 112 where supported, or dial your local emergency number directly.</Text>
          <Text style={{ ...type.sub, textAlign: "center" }}>Calling does not share a pin with your contacts.</Text>
        </Card>
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Card style={styles.card}>
          <Pressable accessibilityRole="button" accessibilityState={{ busy }}
            onPress={busy ? cancel : pin ? share : locate}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Ionicons name={pin ? "share-social-outline" : "location-outline"} color={colors.terra} size={27} />
            <View style={{ flex: 1 }}>
              <Text style={type.bodyBold}>{busy ? "Finding your location…" : pin ? "Choose who to share with" : "Share my location"}</Text>
              <Text style={type.sub}>{busy ? "Tap to cancel" : pin ? "Share a help request with this one-time pin" : "Review a map pin before sharing"}</Text>
            </View>
            <Ionicons name={busy ? "close" : "chevron-forward"} color={colors.terra} size={21} />
          </Pressable>
          {!!pin && <>
            <Text selectable style={type.sub} accessibilityLiveRegion="polite">{pin.message}</Text>
            <PillButton label="Discard pin" kind="soft" height={48} onPress={cancel} />
          </>}
        </Card>
        <SectionLabel>My people</SectionLabel>
        {contacts.length === 0 && <Text style={type.sub}>Save someone you trust for quick calls or texts.</Text>}
        {contacts.map(c => (
          <Card key={c.id} style={[styles.card, styles.row]}>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyBold}>{c.name}</Text>
              <Text selectable style={type.sub}>{c.phone}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Text ${c.name}`}
              onPress={() => openPhone(c.phone, "sms")}
              style={({ pressed }) => [styles.circle, { backgroundColor: colors.terraSoft }, pressed && styles.pressed]}>
              <Ionicons name="chatbubble-outline" size={23} color={colors.terra} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Call ${c.name}`}
              onPress={() => openPhone(c.phone, "tel")}
              style={({ pressed }) => [styles.circle, { backgroundColor: colors.green }, pressed && styles.pressed]}>
              <Ionicons name="call" size={23} color={colors.white} />
            </Pressable>
          </Card>
        ))}
        <Card style={styles.card}>
          <Text style={type.bodyBold}>Add a person</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Name" accessibilityLabel="Name"
            placeholderTextColor={colors.muted} style={styles.field} />
          <TextInput value={phone} onChangeText={setPhone} placeholder="Phone number" accessibilityLabel="Phone number"
            placeholderTextColor={colors.muted} keyboardType="phone-pad" style={styles.field} />
          {!!formError && <Text accessibilityRole="alert" style={styles.error}>{formError}</Text>}
          <PillButton label="Add to my people" kind="outline" height={52} onPress={addPerson} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.screen, paddingTop: 6, gap: space.gapLg },
  card: { padding: 16, gap: space.gap },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  circle: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.75 },
  field: { minHeight: 52, borderRadius: radius.chip, borderWidth: 1, borderColor: colors.fieldBorder,
    backgroundColor: colors.bg, paddingHorizontal: 14, fontFamily: font.body, fontSize: 17, color: colors.ink },
  error: { ...type.bodyBold, color: colors.red },
});
