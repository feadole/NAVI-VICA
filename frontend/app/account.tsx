import React, { useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Card, PillButton, Row, ScreenHeader } from "../components/ui";
import { colors, type } from "../theme";
import { getAccount, signOut, subscribeAuth } from "../lib/auth";
import { flushProfile, getState, setState, subscribe } from "../lib/store";
import { speak } from "../lib/speech";
import { endVoice } from "../lib/conversation";

export default function Account() {
  const account = useSyncExternalStore(subscribeAuth, getAccount);
  const { profile } = useSyncExternalStore(subscribe, getState);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const locked = useRef(false);
  const name = profile.name || account?.name || "Your profile";
  if (!account) return null;
  const device = !!account.vault;
  const identifier = account.email || (account.phone ? "+" + account.phone.replace(/^\+/,"") : "");
  async function leave(switching: boolean, discard = false) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    endVoice();
    try {
      if (!discard && !await flushProfile()) {
        const message = "Some changes weren’t saved. Free storage and retry, or sign out without those changes.";
        setError(message);
        speak(message,{private:true,force:true});
        return;
      }
      await signOut(switching);
    } catch {
      setError("Couldn’t sign out. Check your connection and try again.");
    } finally { locked.current = false; setBusy(false); }
  }
  const chevron = <Ionicons name="chevron-forward" color={colors.muted} size={20}/>;
  return <SafeAreaView style={styles.page} edges={["top","left","right"]}>
    <ScreenHeader title="My account" onBack={()=>router.canGoBack()?router.back():router.replace("/home")}/>
    <ScrollView contentContainerStyle={styles.body}>
      <Card style={styles.card}>
        <View style={styles.identity}>
          <View style={styles.avatar}>
            <Ionicons name="person" color={colors.cyan} size={26}/>
          </View>
          <View style={{flex:1,gap:3}}>
            <Text accessibilityRole="header" style={type.h3}>{name}</Text>
            {identifier ? <Text selectable style={type.body}>{identifier}</Text> : <Text style={type.body}>Device sign-in</Text>}
          </View>
        </View>
        <Text style={type.sub}>{device ? "Only on this device. No email or SMS alerts." +
          (Platform.OS === "web" ? " Use the same browser and web address to sign in again." : " Sign in here to return to this profile.") :
          account.id.startsWith("google-web:") ? "Signed in with Google. Your records stay in this browser. Sign out before sharing this device." :
          "Signed in online. Your records stay on this device."}</Text>
      </Card>
      <Row title="Personalize VICA" onPress={()=>router.navigate("/setup")}
        icon={<Ionicons name="options-outline" size={23} color={colors.cyan}/>} right={chevron}/>
      <Row title="Accessibility settings" right={chevron}
        icon={<Ionicons name="volume-high" size={23} color={colors.cyan}/>} onPress={()=>router.navigate("/settings")}/>
      <Text style={type.body}>Switching or signing out clears this conversation.</Text>
      {!!error && <Text style={[type.body,{color:colors.rose}]} accessibilityRole="alert">{error}</Text>}
      {busy ? <ActivityIndicator size="large" color={colors.cyan} /> : <>
        {error.startsWith("Some changes") ? <>
          <PillButton label="Retry saving" onPress={()=>{setState({});void leave(false);}}/>
          <PillButton label="Sign out without saving" kind="red" onPress={()=>void leave(false,true)}/>
        </> : <>
          <PillButton label="Switch account" onPress={()=>void leave(true)}
            icon={<Ionicons name="people" color={colors.white} size={23}/>}/>
          <PillButton label="Sign out" kind="outline" onPress={()=>void leave(false)}/>
        </>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  page:{flex:1,backgroundColor:colors.bg},
  body:{paddingHorizontal:18,paddingTop:6,paddingBottom:36,gap:14,maxWidth:530,width:"100%",alignSelf:"center"},
  card:{padding:17,gap:16},
  identity:{flexDirection:"row",alignItems:"center",gap:12},
  avatar:{alignItems:"center",justifyContent:"center",width:54,height:54,borderRadius:28,backgroundColor:colors.terraFaintBg},
});
