import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AppState, Keyboard, Linking, ScrollView, Share, StyleSheet, Text, TextInput, View,
} from "react-native";
import { Pressable } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Location from "expo-location";
import { colors, font, radius, space, type } from "../theme";
import { Card, PillButton, ScreenHeader, SectionLabel } from "../components/ui";
import { getState, setState, subscribe, uid } from "../lib/store";
import { speak } from "../lib/speech";
import { EmergencyDialer, openEmergencyPhone } from "../components/EmergencyDialer";
import { confirmCall, contactNumber, dismissCall, emergencyFallback, focusContacts, handleContactRequest, type CallOffer } from "../lib/contactVoice";

export default function SosScreen() {
  const { contacts } = useSyncExternalStore(subscribe, getState);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [relation, setRelation] = useState("");
  const [editing, setEditing] = useState("");
  const [editedRole, setEditedRole] = useState("");
  const [offer, setOffer] = useState<CallOffer | null>(null);
  const scroll = useRef<ScrollView>(null);
  const [formError, setFormError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState<{ message: string; timestamp: number } | null>(null);
  const request = useRef(0);

  // A contact action, cancellation or departure invalidates a pending GPS lookup.
  const cancel = useCallback(() => {
    dismissCall();
    request.current++;
    setBusy(false); setPin(null); setError(""); setNotice("");
  }, []);

  const openPhone = useCallback(async (raw: string, method: "tel" | "sms") => {
    cancel();
    const id = request.current;
    const number = contactNumber(raw);
    if (!number) return setError("Check the number and add this person again with a full phone number.");
    setNotice(method === "tel" ? "Opening the phone app. Check the number there."
      : "Opening Messages. Write and send your text there.");
    try {
      await Linking.openURL(`${method}:${number}`);
    } catch {
      if (id !== request.current) return;
      const text = method === "tel" ? "Couldn’t open the phone. Use the phone app directly." : "Couldn’t open Messages.";
      setError(text);
      speak(text);
    }
  }, [cancel]);

  useFocusEffect(useCallback(() => {
    request.current++;
    setBusy(false); setPin(null); setError(""); setOffer(null); setNotice(""); setShowHelp(false);
    const blur = focusContacts({
      show(next) {
        setOffer(next);
        if (next) {
          request.current++;
          setBusy(false); setPin(null); setError(""); setNotice(""); setShowHelp(false);
          requestAnimationFrame(() => scroll.current?.scrollTo({ y: 0 }));
        }
      },
      dial(number) { void openPhone(number, "tel"); },
      dialEmergency(number) {
        cancel();
        const id = request.current;
        setNotice("Complete the call to " + number + " on your phone. " + emergencyFallback);
        void openEmergencyPhone(number).catch(()=>{
          if(id!==request.current)return;
          setError("I couldn’t open your dialer. Call your local emergency number directly or use Emergency SOS.");
          speak(emergencyFallback);
        });
      },
    });
    const state = AppState.addEventListener("change", value => { if (value !== "active") dismissCall(); });
    return () => { request.current++; state.remove(); blur(); };
  }, [openPhone,cancel]));

  useEffect(() => {
    if (!offer) return;
    const expiry = setTimeout(() => {
      dismissCall(offer);
      setNotice(offer.emergency ? "This request expired. Call your local emergency number directly." :
        "That request expired. Choose a saved contact to try again.");
    }, offer.emergency ? Math.max(0,offer.emergency.expires - Date.now()) : 60000);
    return () => clearTimeout(expiry);
  }, [offer]);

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
    cancel();
    const number = contactNumber(phone);
    if (!name.trim() || !number) return setFormError("Enter a name and a phone number with 7 to 15 digits.");
    if (contacts.some(c => contactNumber(c.phone) === number)) return setFormError("That number is already saved.");
    Keyboard.dismiss();
    setState(s => ({ contacts: [...s.contacts, { id: uid(), name: name.trim(), phone: number, relation: relation.trim() }] }));
    setNotice("Contact saved. Choose Text or Call under My people.");
    speak("Contact saved. Say call " + name.trim() + " to open their details.");
    setName(""); setPhone(""); setRelation(""); setFormError("");
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScreenHeader title="Get help" onBack={() => router.canGoBack() ? router.back() : router.replace("/home")} />
      {!!(error || notice) && <Text accessibilityRole={error ? "alert" : "text"} accessibilityLiveRegion="polite"
        style={[styles.notice, error ? styles.error : type.bodyBold]}>{error || notice}</Text>}
      <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {offer && !offer.emergency && <Card style={styles.card}>
          <SectionLabel>My people</SectionLabel>
          <Text style={type.bodyBold} accessibilityLiveRegion="polite">
            {offer.choices.length ? "Check the person and number, then open the dialer or cancel." : offer.prompt}
          </Text>
          {offer.choices.map(c => (
            <View key={c.id} style={{ gap: 8 }}>
              <Text style={type.body}>{c.name}{c.relation ? " · " + c.relation : ""}</Text>
              <Text selectable style={type.sub}>{c.phone}</Text>
              <PillButton label={"Open dialer for " + c.name}
                onPress={() => {
                  const result = confirmCall(offer, c.id);
                  setNotice(result);
                  speak(result);
                }} />
            </View>
          ))}
          {!offer.choices.length && <PillButton label="Add a person" onPress={() => {
            dismissCall(offer);
            requestAnimationFrame(() => scroll.current?.scrollToEnd());
          }} />}
          <PillButton label={offer.choices.length ? "Cancel call" : "Dismiss"} kind="soft" onPress={() => {
            dismissCall(offer);
            if (offer.choices.length) {
              const text = "Call cancelled. I didn’t open the phone.";
              setNotice(text);
              speak(text);
            }
          }} />
        </Card>}
        <EmergencyDialer typed offer={offer?.emergency} onCommand={text=>{
          const message = handleContactRequest(text,"/sos");
          if (message) {
            if (text === "cancel call") setNotice(message);
            speak(message);
          }
        }}/>
        <Card style={styles.card}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHelp }}
            onPress={() => setShowHelp(value => !value)} style={styles.row}>
            <Ionicons name="chatbubble-outline" size={25} color={colors.terraDeep} />
            <View style={{ flex: 1 }}>
              <Text style={type.bodyBold}>{showHelp ? "Hide help message" : "Show a help message"}</Text>
              <Text style={type.sub}>For someone nearby. Nothing is sent.</Text>
            </View>
            <Ionicons name={showHelp ? "chevron-up" : "chevron-down"} color={colors.terraDeep} size={21} />
          </Pressable>
          {showHelp && <Text style={type.h2} selectable accessibilityLiveRegion="polite">
            I need help. Please stay with me. Can we communicate in writing?
          </Text>}
        </Card>
        <Card style={styles.card}>
          <Pressable accessibilityRole="button" accessibilityState={{ busy }}
            onPress={busy ? cancel : pin ? share : locate}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Ionicons name={pin ? "share-social-outline" : "location-outline"} color={colors.terraDeep} size={27} />
            <View style={{ flex: 1 }}>
              <Text style={type.bodyBold}>{busy ? "Finding your location…" : pin ? "Choose who to share with" : "Share my location"}</Text>
              <Text style={type.sub}>{busy ? "Tap to cancel" : pin ? "Share a help request with this one-time pin" : "Review a map pin before sharing"}</Text>
            </View>
            <Ionicons name={busy ? "close" : "chevron-forward"} color={colors.terraDeep} size={21} />
          </Pressable>
          {!!pin && <>
            <Text selectable style={type.sub} accessibilityLiveRegion="polite">{pin.message}</Text>
            <PillButton label="Discard pin" kind="soft" height={48} onPress={cancel} />
          </>}
        </Card>
        <SectionLabel>My people</SectionLabel>
        <Text style={type.body}>Choose Text to open Messages or Call to open the phone app.</Text>
        {contacts.map(c => (
          <Card key={c.id} style={styles.card}>
            <View>
              <Text style={type.bodyBold}>{c.name}</Text>
              {!!c.relation && <Text style={type.sub}>{c.relation}</Text>}
              <Text selectable style={type.body}>{c.phone}</Text>
            </View>
            <View style={[styles.row, { flexWrap:"wrap" }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Text ${c.name}`}
                onPress={() => openPhone(c.phone, "sms")}
                style={({ pressed }) => [styles.action, { backgroundColor: colors.terraSoft }, pressed && styles.pressed]}>
                <Ionicons name="chatbubble-outline" size={23} color={colors.terraDeep} />
                <Text style={[type.bodyBold, {color:colors.terraDeep}]}>Text</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Call ${c.name}`}
                onPress={() => openPhone(c.phone, "tel")}
                style={({ pressed }) => [styles.action, { backgroundColor: colors.green }, pressed && styles.pressed]}>
                <Ionicons name="call" size={23} color={colors.white} />
                <Text style={[type.bodyBold, {color:colors.white}]}>Call</Text>
              </Pressable>
            </View>
            {editing === c.id ? <>
              <TextInput value={editedRole} onChangeText={setEditedRole} maxLength={40}
                placeholder="Relationship, e.g. daughter" accessibilityLabel={"Relationship to " + c.name}
                placeholderTextColor={colors.muted} style={styles.field} />
              <PillButton label="Save relationship" kind="soft" onPress={() => {
                cancel();
                setState(s => ({ contacts: s.contacts.map(person => person.id === c.id
                  ? { ...person, relation: editedRole.trim() } : person) }));
                Keyboard.dismiss(); setEditing("");
                const text = editedRole.trim() ? "Relationship saved." : "Relationship removed.";
                setNotice(text);
                speak(text);
              }} />
              <PillButton label="Cancel" kind="outline" onPress={() => setEditing("")} />
            </> : <Pressable accessibilityRole="button" accessibilityLabel={"Edit relationship to " + c.name}
              style={styles.row} onPress={() => { cancel(); setEditing(c.id); setEditedRole(c.relation || ""); }}>
              <Text style={type.bodyBold}>{c.relation ? "Edit relationship" : "Add relationship"}</Text>
            </Pressable>}
          </Card>
        ))}
        <Card style={styles.card}>
          <Text style={type.bodyBold}>Add a person</Text>
          <TextInput value={name} maxLength={70} onChangeText={setName} placeholder="Name" accessibilityLabel="Name"
            placeholderTextColor={colors.muted} style={styles.field} />
          <TextInput value={relation} onChangeText={setRelation} maxLength={40}
            placeholder="Relationship, e.g. daughter" accessibilityLabel="Relationship, optional"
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
  action: { flexDirection:"row", flexGrow:1, minHeight: 50, gap:8, paddingHorizontal:12, paddingVertical:8,
    borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  notice: { paddingHorizontal:space.screen, paddingBottom:12 },
  pressed: { opacity: 0.75 },
  field: { minHeight: 52, borderRadius: radius.chip, borderWidth: 1, borderColor: colors.fieldBorder,
    backgroundColor: colors.bg, paddingHorizontal: 14, fontFamily: font.body, fontSize: 17, color: colors.ink },
  error: { ...type.bodyBold, color: colors.rose },
});
