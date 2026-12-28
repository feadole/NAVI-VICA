import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet,
  Text, TextInput, View, useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "../components/Pressable";
import { WaveMark } from "../components/VoiceOrb";
import { VoiceWave } from "../components/VoiceWave";
import { colors, font, type } from "../theme";
import { announceButtons, speak, stop } from "../lib/speech";
import {
  authConfigured, deviceSignIn, emailAuth, getAccount, getAuthNotice, socialAuth, socialProviders, subscribeAuth,
} from "../lib/auth";
import { authError, providers, type SocialProvider } from "../lib/authCore";

const brandIcons = {
  google:"logo-google", github:"logo-github", apple:"logo-apple", azure:"logo-microsoft",
} as const satisfies Record<SocialProvider, keyof typeof Ionicons.glyphMap>;

function deviceError(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : "";
  if (code === "invalid_credentials") return Platform.OS === "web"
    ? "Check your email and password. Use the same browser and web address where you created this account."
    : "Check your email and password. Use the device where you created this account.";
  if (code === "user_already_exists") return "An account with that email already exists here. Try signing in.";
  if (code === "weak_password") return "Use at least eight characters for your password.";
  return Platform.OS === "web" ? "Couldn’t open device storage. Allow site storage and use a secure browser."
    : "Couldn’t open your account. Check that the device is unlocked and has free storage.";
}

export default function SignIn() {
  const {height,width} = useWindowDimensions();
  const compact = height < 745;
  const hasOriginalSite = Platform.OS === "web" && typeof document !== "undefined" &&
    !!document.querySelector('meta[name="vica-classic"]');
  const account = useSyncExternalStore(subscribeAuth,getAccount);
  const notice = useSyncExternalStore(subscribeAuth,getAuthNotice);
  const [device,setDevice] = useState(!authConfigured);
  const [creating,setCreating] = useState(false);
  const [busy,setBusy] = useState(false);
  const [name,setName] = useState("");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [visible,setVisible] = useState(false);
  const [error,setError] = useState("");
  const [edited,setEdited] = useState(false);
  const [help,setHelp] = useState(false);
  const [listening,setListening] = useState(false);
  const working = useRef(false);
  const emailField = useRef<TextInput>(null);
  const passwordField = useRef<TextInput>(null);
  const scroll = useRef<ScrollView>(null);

  useEffect(()=>()=>{stop();},[]);
  useEffect(()=>{
    if (!notice || account || edited || busy || !announceButtons()) return;
    // Let the previous conversation finish shutting down before confirming.
    const timer = setTimeout(()=>speak(notice,{private:true,force:true}),120);
    return ()=>clearTimeout(timer);
  },[notice, account, edited, busy]);
  const mode = creating ? "signUp" : "signIn";
  const label = creating ? "Create account" : "Sign in";
  const helper = creating
    ? "Enter the name VICA should call you, your email, and a password of at least eight characters. Then select Create account."
    : "Enter your email and password, then select Sign in. If this is your first visit, choose Create account.";
  function instructions() {
    if (listening) { stop();return; }
    const done = ()=>setListening(false);
    setListening(true);
    speak("Welcome to NAVI-VICA. " + helper + (device ? " This account stays on this device." : "") +
      " The microphone stays off while you sign in.",{private:true,force:true,onStopped:done,onError:done,onDone:done});
  }
  function report(message:string) {
    setError(message);
    speak(message,{private:true,force:true});
  }
  function edit() { setError(""); setEdited(true); }
  function changeMode(create:boolean,local = device) {
    if (working.current) return;
    edit();
    setCreating(create);
    setDevice(local);
    setPassword("");
    setVisible(false);
    setHelp(false);
    setName("");
    if (local !== device) setEmail("");
    scroll.current?.scrollTo({y:0,animated:false});
  }
  async function run(action:()=>Promise<void>) {
    if (working.current) return;
    working.current = true;
    Keyboard.dismiss();
    setError("");
    setEdited(false);
    setBusy(true);
    setPassword("");
    setVisible(false);
    try { await action(); }
    catch (e) { report(device ? deviceError(e) : authError(e)); }
    finally { working.current = false; setBusy(false); }
  }
  function submit(link = false) {
    if (working.current) return;
    const address = email.trim();
    if (creating && !name.trim()) return report("Enter the name you’d like VICA to use.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return report("Enter a valid email address.");
    if (!link && !password) return report("Enter your password.");
    if (creating && password.trim().length<8) return report("Use at least eight characters for your password.");
    void run(()=>device
      ? deviceSignIn(mode,address,password,name.trim())
      : emailAuth(link ? "link" : mode,address,password,name.trim()));
  }

  if (account) return <View style={styles.loading}>
    <ActivityIndicator size="large" color={colors.cyan}/><Text accessibilityLiveRegion="polite" style={type.body}>Opening your profile…</Text>
  </View>;
  return <SafeAreaView style={styles.screen}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS==="ios"?"padding":undefined}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.wrap,{paddingHorizontal:width<360?17:24,paddingTop:compact?8:18}]}>
        <View style={styles.top}>
          <View style={styles.wordmark}><WaveMark size={28} color={colors.cyan}/><Text style={styles.brand}>NAVI-VICA</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel={listening?"Stop instructions":"Listen to sign-in instructions"}
            spokenLabel={false} onPress={instructions} style={styles.listen}>
            <Ionicons name={listening?"stop":"volume-high"} color={colors.cyan} size={19}/>
            <Text style={styles.link}>{listening?"Stop":"Listen"}</Text>
          </Pressable>
        </View>

        <View style={[styles.hero,{marginBottom:compact?16:24}]}>
          <VoiceWave height={creating ? (compact?58:86) : compact?86:125} active={listening}/>
          <Text style={[type.h1,styles.center,{fontSize:width<360?26:30}]} accessibilityRole="header">
            {creating ? "Create your account" : "Welcome to VICA"}
          </Text>
          <Text style={styles.subtitle}>{creating ? "Make VICA your own." : "Sign in to your personal assistant."}</Text>
        </View>

        <View style={[styles.fields, {gap:compact?12:16}]}>
          {creating && <View style={styles.group}>
            <Text style={type.bodyBold}>Your name</Text>
            <View style={styles.field}>
              <Ionicons name="person-outline" color={colors.muted} size={22}/>
              <TextInput value={name} onChangeText={value=>{edit();setName(value);}} editable={!busy}
                style={styles.input} placeholder="What should I call you?" placeholderTextColor={colors.faint}
                accessibilityLabel="Your name" autoComplete="given-name" maxLength={40} autoCapitalize="words"
                onSubmitEditing={()=>emailField.current?.focus()} returnKeyType="next"/>
            </View>
          </View>}
          <View style={styles.group}>
            <Text style={type.bodyBold}>Email address</Text>
            <View style={styles.field}>
              <Ionicons name="mail-outline" color={colors.muted} size={22}/>
              <TextInput ref={emailField} value={email} onChangeText={value=>{edit();setEmail(value);}} editable={!busy}
                autoCapitalize="none" autoCorrect={false} maxLength={254} autoComplete="email" keyboardType="email-address"
                style={styles.input} placeholder="you@example.com" placeholderTextColor={colors.faint}
                accessibilityLabel="Email address" onSubmitEditing={()=>passwordField.current?.focus()} returnKeyType="next"/>
            </View>
          </View>
          <View style={styles.group}>
            <Text style={type.bodyBold}>Password</Text>
            <View style={styles.field}>
              <Ionicons name="lock-closed-outline" color={colors.muted} size={22}/>
              <TextInput ref={passwordField} value={password} onChangeText={value=>{edit();setPassword(value);}} editable={!busy}
                style={styles.input} placeholder={creating?"At least 8 characters":"Enter your password"} placeholderTextColor={colors.faint}
                secureTextEntry={!visible} autoComplete={creating?"new-password":"current-password"}
                autoCorrect={false} autoCapitalize="none" accessibilityLabel="Password" returnKeyType="go" onSubmitEditing={()=>submit()}/>
              <Pressable accessibilityRole="button" accessibilityLabel={visible?"Hide password":"Show password"}
                style={styles.eye} disabled={busy} onPress={()=>setVisible(!visible)}>
                <Ionicons name={visible?"eye-off-outline":"eye-outline"} size={24} color={colors.muted}/>
              </Pressable>
            </View>
          </View>
          {!!error && <Text style={[type.bodyBold,{color:colors.rose}]} accessibilityRole="alert">{error}</Text>}
          {!!notice && !edited && !error && !busy && <Text style={[type.body,{color:colors.mint}]} accessibilityLiveRegion="polite">{notice}</Text>}
          {device && creating && <Text style={type.sub}>This account is saved only here. Keep your password safe. Device accounts have no email reset.</Text>}
          <Pressable accessibilityLabel={label} accessibilityRole="button" disabled={busy} onPress={()=>submit()}
            accessibilityState={{busy,disabled:busy}} style={({pressed})=>[styles.primary,(pressed||busy)&&{opacity:.74}]}>
            {busy ? <ActivityIndicator color={colors.bg}/> : null}
            <Text style={styles.primaryText}>{busy ? (creating?"Creating account…":"Signing in…") : label}</Text>
            {!busy && <Ionicons name="arrow-forward" size={22} color={colors.bg}/>}
          </Pressable>
          {!device && !creating && <Pressable accessibilityRole="button" style={styles.secondary} disabled={busy} onPress={()=>submit(true)}>
            <Text style={styles.link}>Email me a sign-in link</Text>
          </Pressable>}
          {!device && socialProviders.map(provider=>
            <Pressable accessibilityRole="button" style={styles.provider} key={provider} disabled={busy}
              onPress={()=>void run(()=>socialAuth(provider))}>
              <Ionicons name={brandIcons[provider]} size={23} color={colors.ink}/>
              <Text style={type.bodyBold}>Continue with {providers[provider]}</Text>
            </Pressable>)}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={creating?"Sign in":"Create account"}
          disabled={busy} onPress={()=>changeMode(!creating)} style={styles.secondary}>
          <Text style={styles.secondaryText}>{creating?"Already registered? ":"New to VICA? "}<Text style={styles.link}>{creating?"Sign in":"Create account"}</Text></Text>
        </Pressable>
        {authConfigured && <Pressable accessibilityRole="button" disabled={busy} onPress={()=>changeMode(false,!device)} style={styles.secondary}>
          <Text style={styles.link}>{device?"Use your connected account":"Use a device account"}</Text>
        </Pressable>}
        <View style={styles.bottom}>
          {hasOriginalSite && !creating && <Pressable accessibilityRole="link"
            accessibilityLabel="Use the original web app" accessibilityHint="Sign in separately for your original web account and care tools."
            disabled={busy} onPress={()=>window.location.assign("/classic/index.html")} style={styles.about}>
            <Ionicons name="globe-outline" color={colors.cyan} size={19}/>
            <Text style={styles.link}>Use the original web app</Text>
          </Pressable>}
          <Pressable accessibilityRole="button" accessibilityState={{expanded:help}} onPress={()=>setHelp(!help)}
            accessibilityLabel={device?"About device accounts":"About sign-in privacy"} style={styles.about}>
            <Ionicons name="shield-checkmark-outline" color={colors.mint} size={19}/>
            <Text style={styles.note}>{device?"Device account":"Sign-in privacy"}</Text>
            <Ionicons name={help?"chevron-up":"chevron-down"} color={colors.muted} size={17}/>
          </Pressable>
          {help && <Text style={[type.sub,styles.center]}>{device
            ? (Platform.OS === "web" ? "Use the same device, browser and web address to sign in again. Clearing site data removes your local account."
              : "Use this app on the same device to sign in again. Removing app data may erase your records.") + " Your email identifies this profile and isn’t verified."
            : "Only your sign-in provider receives your account credentials. VICA keeps your saved preferences on this device."} The microphone stays off while you sign in.</Text>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:colors.bg},
  loading:{flex:1,backgroundColor:colors.bg,alignItems:"center",justifyContent:"center",gap:14},
  wrap:{flexGrow:1,paddingBottom:16,width:"100%",maxWidth:500,alignSelf:"center"},
  top:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  wordmark:{flexDirection:"row",gap:7,alignItems:"center"},
  brand:{fontFamily:font.heading,fontSize:18,letterSpacing:1.6,color:colors.ink},
  listen:{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7,borderRadius:24,minHeight:44,
    backgroundColor:colors.terraFaintBg,paddingHorizontal:14},
  hero:{alignItems:"center",gap:5},
  center:{textAlign:"center"},
  subtitle:{...type.body,color:colors.muted,textAlign:"center"},
  fields:{width:"100%"},
  group:{gap:6},
  field:{minHeight:55,paddingLeft:15,flexDirection:"row",gap:12,alignItems:"center",borderRadius:16,backgroundColor:colors.card,
    borderWidth:1,borderColor:colors.fieldBorder},
  input:{...type.body,flex:1,minWidth:0,paddingVertical:13,paddingRight:6},
  eye:{minHeight:52,width:50,justifyContent:"center",alignItems:"center"},
  primary:{backgroundColor:colors.cyan,minHeight:57,paddingHorizontal:14,paddingVertical:10,marginTop:6,flexDirection:"row",
    alignItems:"center",justifyContent:"center",gap:12,borderRadius:17},
  primaryText:{fontFamily:font.heading,fontSize:18,color:colors.bg},
  link:{fontFamily:font.bodyBold,fontSize:17,color:colors.cyan},
  secondary:{alignItems:"center",justifyContent:"center",minHeight:53,paddingHorizontal:6,marginTop:6},
  secondaryText:{...type.body,textAlign:"center",color:colors.muted},
  provider:{paddingHorizontal:12,minHeight:54,borderWidth:1,borderColor:colors.fieldBorder,borderRadius:17,flexDirection:"row",
    justifyContent:"center",alignItems:"center",gap:10},
  bottom:{marginTop:"auto",alignItems:"center",paddingTop:8},
  about:{alignItems:"center",justifyContent:"center",flexDirection:"row",gap:7,minHeight:45,paddingHorizontal:10},
  note:{fontFamily:font.bodyBold,fontSize:15,color:colors.muted},
});
