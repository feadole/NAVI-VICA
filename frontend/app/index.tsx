import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ActivityIndicator, AppState, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet,
  Text, TextInput, View, useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { GoogleAccess } from "../components/GoogleAccess";
import { useEmergencyAccess } from "../components/EmergencyDialer";
import { PhoneField } from "../components/PhoneField";
import { internationalPhone, regionForLocale, type Country } from "../lib/phone";
import { Pressable } from "../components/Pressable";
import { accessCommand, initialAccess, type AccessState } from "../lib/accessCommands";
import { feedbackRequest } from "../lib/voiceCommands";
import { useAccessVoice } from "../lib/useAccessVoice";
import { resumeVoiceAfterSignIn } from "../lib/conversation";
import { SpokenFeedback } from "../components/SpokenFeedback";
import { openingLine, useOpeningGreeting } from "../lib/useOpeningGreeting";
import { WaveMark } from "../components/VoiceOrb";
import { VoiceWave } from "../components/VoiceWave";
import { colors, font, type } from "../theme";
import { announceButtons, speak, setSpokenFeedback } from "../lib/speech";
import {
  authConfigured, directGoogle, googleIdentity, smsConfigured, requestPhoneCode, verifyPhoneCode, deviceSignIn, passkeyAvailable, passkeyEnrolled, passkeyError, passkeySignIn, legacyAvailable, legacyError, importLegacy, emailAuth, getAccount, getAuthNotice, dismissAuthNotice, socialAuth, socialProviders, subscribeAuth,
} from "../lib/auth";
import { authError, providers, type SocialProvider } from "../lib/authCore";

const brandIcons = {
  google:"logo-google", github:"logo-github", apple:"logo-apple", azure:"logo-microsoft",
} as const satisfies Record<SocialProvider, keyof typeof Ionicons.glyphMap>;

function deviceError(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : "";
  if (code === "invalid_credentials") return Platform.OS === "web"
    ? "Check your sign-in details. Use the same browser and web address where you created this account."
    : "Check your sign-in details. Use the device where you created this account.";
  if (code === "user_already_exists") return "An account with those details already exists here. Try signing in.";
  if (code === "weak_password") return "Use at least eight characters for your password.";
  return Platform.OS === "web" ? "Couldn’t open device storage. Allow site storage and use a secure browser."
    : "Couldn’t open your account. Check that the device is unlocked and has free storage.";
}

const web = Platform.OS==="web";
const protection = web ? "passkey" : "biometrics";
type Form = "email" | "phone" | "import";

function Brand({inverse=false}:{inverse?:boolean}){
  return <View style={styles.wordmark}><WaveMark size={30} color={inverse?"#BAE4E0":colors.cyan}/>
    <Text style={[styles.brand,inverse&&{color:"white"}]}>NAVI-VICA</Text></View>;
}

export default function SignIn(){
  const {height,width,fontScale} = useWindowDimensions();
  const wide = web && width>=920 && height>=670 && fontScale<=1.4;
  const compact = height<735;

  const account = useSyncExternalStore(subscribeAuth,getAccount);
  const notice = useSyncExternalStore(subscribeAuth,getAuthNotice);
  const [capability,setCapability] = useState({available:false,enrolled:false});
  const [old] = useState(()=>legacyAvailable());
  const [form,setForm] = useState<Form>("email");
  const [chat,setChat]=useState(false);
  const [country,setCountry]=useState<Country|undefined>(()=>regionForLocale(Intl.DateTimeFormat().resolvedOptions().locale));
  const [number,setNumber]=useState("");
  const [challenge,setChallenge]=useState("");
  const [code,setCode]=useState("");
  const [retryAt,setRetryAt]=useState(0);
  const [cooldown,setCooldown]=useState(false);
  const [options,setOptions]=useState(false);
  const [flow,setFlow] = useState<AccessState>(initialAccess);
  const [reply,setReply] = useState("");
  const [error,setError] = useState("");
  const [message,setMessage] = useState("");
  const [password,setPassword] = useState("");
  const [newPassword,setNewPassword] = useState("");
  const [visible,setVisible] = useState(false);
  const [device,setDevice] = useState(!authConfigured);
  const [busy,setBusy] = useState(false);
  const [help,setHelp] = useState(false);
  const [continueVoice,setContinueVoice] = useState(false);
  const working = useRef(false);
  const emailField = useRef<TextInput>(null);
  const passwordField = useRef<TextInput>(null);
  const scroll = useRef<ScrollView>(null);
  const voice = useAccessVoice(handle,setReply);
  const emergency = useEmergencyAccess(voice.say);
  const {name,email,creating,step} = flow;
  const opening=useOpeningGreeting(!!account || !!notice);
  const importing = form==="import";
  const google = !!directGoogle || (authConfigured && socialProviders.includes("google"));
  const [googlePrompt,setGooglePrompt]=useState(0);
  const enrolled = capability.available && capability.enrolled;
  const canEnroll = capability.available && (web || !capability.enrolled);
  const phone = form==="phone";
  const sms = phone && smsConfigured && !device;
  const local = device || (phone && !sms);
  const canUsePhone = smsConfigured || web;
  const usePhone = importing || (!creating && !phone && web && local && old);
  const codeEntry = sms && !!challenge;
  const assistant = !importing && !codeEntry;
  const methodTitle = creating ? "Create account" : "Sign in";
  useEffect(()=>{
    // Returning to this tab or application must never expose an unmasked password.
    const hide=()=>setVisible(false);
    const sub=AppState.addEventListener("change",state=>{if(state!=="active")hide();});
    if(web) window.addEventListener("blur",hide);
    return ()=>{sub.remove();if(web)window.removeEventListener("blur",hide);};
  },[]);
  useEffect(()=>{
    if(!retryAt)return;
    const timeout=setTimeout(()=>setCooldown(false),Math.max(0,retryAt-Date.now()));
    return ()=>clearTimeout(timeout);
  },[retryAt]);
  useEffect(()=>{
    let current=true;
    Promise.all([passkeyAvailable(),passkeyEnrolled()]).then(([available,enrolled])=>{
      if(current) setCapability({available,enrolled});
    }).catch(()=>{});
    return ()=>{current=false;};
  },[]);
  useEffect(()=>{
    if (!notice || account || !announceButtons() || busy || reply || error) return;
    const timer=setTimeout(()=>speak(notice,{private:true,force:true}),180);
    return ()=>clearTimeout(timer);
  },[notice, account, busy, reply, error]);
  function report(text:string){
    setError(text);
    speak(text,{force:true,private:true});
  }
  function showForm(next:Form,state=initialAccess,resume=false){
    if(working.current)return;
    setGooglePrompt(0);
    emergency.dismiss();
    opening.interrupt();
    dismissAuthNotice();
    voice.end();
    setFlow(state); setForm(next); setVisible(false); setHelp(false);setOptions(false);
    setNumber("");setChallenge("");setCode("");
    setPassword(""); setNewPassword(""); setMessage(""); setError(""); setReply("");
    setContinueVoice(resume);
    if(next==="import")setDevice(true);
    scroll.current?.scrollTo({y:0,animated:false});
  }
  async function run(action:()=>Promise<void>,kind:"key"|"cloud"|"local"|"legacy",resume:boolean){
    if(working.current)return;
    setGooglePrompt(0);
    emergency.dismiss();
    opening.interrupt();
    working.current=true;
    voice.end();
    setBusy(true);setError("");setCode("");setPassword("");setNewPassword("");setVisible(false);
    Keyboard.dismiss();
    resumeVoiceAfterSignIn(resume);
    try {
      await action();
      if(!getAccount()){
        resumeVoiceAfterSignIn(false);
        setReply("");
      }
    } catch(e) {
      resumeVoiceAfterSignIn(false);
      report(kind==="key"?passkeyError(e):kind==="legacy"?legacyError(e):kind==="local"?deviceError(e):authError(e));
    } finally {working.current=false;setBusy(false);}
  }
  function verify(state:AccessState,resume=voice.active.current){
    setFlow({...state,step:"verify"});
    setContinueVoice(resume);
    setReply("Confirm your identity on this device.");
    void run(()=>passkeySignIn(state.creating?"signUp":"signIn",state.name),"key",resume);
  }
  function handle(text:string){
    if(working.current || !assistant || !text.trim())return;
    dismissAuthNotice();
    setError("");setMessage("");
    if(emergency.handle(text)){setGooglePrompt(0);return;}
    const preference=feedbackRequest(text);
    if(preference){
      if(preference==="text")voice.end();
      setSpokenFeedback(preference==="on");
      voice.say(preference==="text"?"Microphone and automatic speech off. Type your next message here.":
        preference==="off"?"Automatic speech off. Replies appear here.":"Spoken feedback on.");
      return;
    }
    const turn=accessCommand(flow,text,{...capability,native:!web,google});
    setFlow(turn.next);
    const resume=voice.active.current;
    if(turn.action==="verify"){verify(turn.next,resume);return;}
    if(turn.action==="google"){
      if(directGoogle){
        voice.end();setContinueVoice(resume);setVisible(false);setPassword("");
        voice.say("Choose your Google account to continue. If it doesn’t open, use Continue with Google below.");
        setGooglePrompt(n=>n+1);
      } else void run(()=>socialAuth("google"),"cloud",resume);
      return;
    }
    if(turn.action==="phone"){
      if(!canUsePhone){voice.say("Phone sign-in is unavailable here. Choose email.");return;}
      showForm("phone",turn.next,resume);
      voice.say(turn.reply);
      return;
    }
    if (turn.next.step==="name" || turn.next.step==="address" || turn.next.creating!==creating) {
      setForm("email");setPassword("");setNumber("");setVisible(false);setContinueVoice(false);
    }
    if(turn.action==="private"){
      showForm("email",turn.next,resume);
      setTimeout(()=>passwordField.current?.focus(),140);
    }
    if(turn.action==="stop")voice.end();
    voice.say(turn.reply);
  }
  function submit(link=false){
    const address=phone?internationalPhone(number,country)?.number:email.trim();
    if(codeEntry){
      if(!/^\d{6,10}$/.test(code))return report("Enter the code from your text message.");
      void run(()=>verifyPhoneCode(challenge,code),"cloud",continueVoice);
      return;
    }
    if(creating && !name.trim())return report("Enter the name you’d like VICA to use.");
    if(phone && !address)return report("Check the country code and phone number.");
    if(!address || (!phone && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) && !(usePhone && /^\+?[\d ().-]{7,}$/.test(address))))
      return report(usePhone?"Enter a valid email address or phone number.":"Enter a valid email address.");
    if(sms) {sendCode(address);return;}
    if(!link&&!password)return report("Enter your password.");
    if(creating && password.trim().length<8)return report("Use at least eight characters for your password.");
    if(importing){
      if(password.trim().length<8 && newPassword.trim().length<8)return report("Choose a new password with at least eight characters.");
      void run(()=>importLegacy(address,password,newPassword||undefined),"legacy",false);
      return;
    }
    const mode=creating?"signUp":"signIn";
    void run(()=>local?deviceSignIn(mode,address,password,name.trim()):emailAuth(link?"link":mode,address,password,name.trim()),
      local?"local":"cloud",continueVoice);
  }
  function sendCode(address:string){
    if(retryAt>Date.now())return report("Wait one minute before asking for another code.");
    void run(async()=>{
      await requestPhoneCode(address,creating,name);
      setChallenge(address);setRetryAt(Date.now()+60_000);setCooldown(true);
      scroll.current?.scrollTo({y:0,animated:false});
      speak("Enter the code from your text message.",{private:true,force:true});
    },"cloud",false);
  }
  const actionTitle=importing?"Import previous account":codeEntry?"Verify code":sms?"Send code":methodTitle;
  const formHelp=importing?"Verify the original account in this browser.":
    codeEntry?"Enter the code sent to the number ending in "+challenge.slice(-4)+".":
    sms?"We’ll send a one-time code by text.":local?"This device only. No email or SMS alerts.":"Use your connected account.";
  function chooseMethod(next:"email"|"phone"){
    if(next===form)return;
    showForm(next,{...initialAccess,creating,name,email},continueVoice);
  }
  function listenHelp(){
    opening.interrupt();
    const text=error || (assistant ? reply || notice || openingLine : formHelp+" The microphone is off for private entry.");
    speak(text,{private:true,intentional:true,force:true,onDone(){if(text===openingLine)opening.completed.current=true;},
      onError(){setReply("Audio didn’t play. You can use the form or chat here.");}});
  }
  function manualEntry(){
    opening.interrupt();
    dismissAuthNotice();
    if(voice.active.current){
      voice.end();
      setReply("Microphone off for private entry.");
    }
  }
  function toggleVoice(){
    opening.interrupt();
    if(voice.enabled){voice.end();voice.say("Microphone off. You can keep typing.");return;}
    Keyboard.dismiss();
    setError("");setReply(step==="welcome"?"Try “hello”, “sign me in” or “create an account”.":reply);
    void voice.start(!opening.completed.current);
  }
  function methodSwitch(){
    if(importing || !canUsePhone)return null;
    return <Pressable accessibilityRole="button" accessibilityLabel={phone?"Email":"Phone"}
      style={styles.linkButton} onPress={()=>chooseMethod(phone?"email":"phone")}>
      <Ionicons name={phone?"mail-outline":"call-outline"} size={18} color={colors.cyan}/>
      <Text style={styles.link}>{phone?"Use email":"Use phone"}</Text>
    </Pressable>;
  }
  function field(key:"name"|"email",title:string,placeholder:string){
    return <View style={styles.group}>
      <View style={styles.fieldLabel}>
        <Text style={[type.bodyBold,{flexShrink:1}]}>{title}</Text>
        {key==="email"&&methodSwitch()}
      </View>
      <TextInput onFocus={manualEntry} value={flow[key]} onChangeText={value=>{setError("");setFlow(s=>({...s,[key]:value}));}}
        autoComplete={key==="name"?"given-name":"email"} ref={key==="email"?emailField:undefined}
        maxLength={key==="name"?40:254} accessibilityLabel={title} autoCorrect={false}
        keyboardType={key==="name"||usePhone?"default":"email-address"}
        autoCapitalize={key==="name"?"words":"none"} onSubmitEditing={()=>key==="name"?emailField.current?.focus():passwordField.current?.focus()}
        returnKeyType="next" style={[styles.field,styles.input,{flex:undefined}]} placeholder={placeholder} placeholderTextColor={colors.faint}/>
    </View>;
  }
  const providerButtons=authConfigured && socialProviders.map(provider=>
    <Pressable key={provider} accessibilityRole="button" accessibilityLabel={"Continue with "+providers[provider]} onPress={()=>void run(()=>socialAuth(provider),"cloud",voice.active.current)}
      style={styles.outline}><Ionicons name={brandIcons[provider]} size={21} color={colors.ink}/>
      <Text style={type.bodyBold}>Continue with {providers[provider]}</Text></Pressable>);
  if(account)return <View style={styles.loading}><ActivityIndicator color={colors.cyan} size="large"/>
    <Text accessibilityLiveRegion="polite" style={type.body}>Opening your profile…</Text></View>;
  const verifying=step==="verify" && assistant;
  const checking=step==="checkName"||step==="checkAddress";
  return <View style={{flex:1,flexDirection:"row"}}>
    {wide && <View style={styles.side}>
      <View style={styles.sideContent}><Brand inverse/></View>
      <View style={styles.sideBody}>
        <View style={styles.sideContent}>
          <Text style={styles.sideTitle}>Everyday support,{"\n"}your way.</Text>

        </View>
        <VoiceWave height={Math.min(190,height*.21)} active={voice.enabled}/>
      </View>
    </View>}
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS==="ios"?"padding":undefined}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={[styles.wrap,{paddingHorizontal:width<360?17:wide?34:24,paddingVertical:compact?8:16}]}>
          <View style={styles.top}>
            {importing ? <Pressable accessibilityRole="button" accessibilityLabel="Back to sign-in"
              disabled={busy} style={styles.linkButton} onPress={()=>{setDevice(!authConfigured);showForm("email");}}>
              <Ionicons name="arrow-back" size={21} color={colors.cyan}/><Text style={styles.link}>Back</Text>
            </Pressable> : wide ? <View/> : <Brand/>}
            <SpokenFeedback/>
          </View>
          <View style={{flexGrow:1,justifyContent:"center",paddingVertical:compact?8:16,gap:compact?10:14}}>
            <View style={{gap:6}}>
              <View style={styles.fieldLabel}>
                <Text style={[type.h1,{flex:1,letterSpacing:-.75,fontSize:width<366?27:32}]} accessibilityRole="header">
                  {assistant?"Hello, I’m VICA.":codeEntry?"Check your texts":actionTitle}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Listen to sign-in instructions" onPress={listenHelp}
                  spokenLabel={false} disabled={busy} style={styles.listen}>
                  <Ionicons name="volume-high-outline" color={colors.cyan} size={23}/>
                </Pressable>
              </View>
              {!assistant && <Text style={styles.lead} accessibilityLiveRegion="polite">{formHelp}</Text>}
              {assistant && !!(reply||notice||opening.blocked) &&
                <Text style={styles.lead} accessibilityLiveRegion="polite">{reply||notice||"Tap the speaker to hear my greeting."}</Text>}
            </View>
            {busy ? <View style={styles.loading}><ActivityIndicator color={colors.cyan} size="large"/>
              <Text style={type.body} accessibilityLiveRegion="polite">{verifying?"Waiting for your device…":sms?"Checking…":creating?"Creating account…":"Signing in…"}</Text>
            </View> : codeEntry ? <>
              <View style={styles.group}>
                <Text style={type.bodyBold}>Verification code</Text>
                <TextInput value={code} onChangeText={v=>{setError("");setCode(v.replace(/\D/g,"").slice(0,10));}}
                  style={[styles.field,styles.input,{flex:undefined}]} accessibilityLabel="Verification code" autoComplete="one-time-code"
                  keyboardType="number-pad" returnKeyType="go" onSubmitEditing={()=>submit()} autoCorrect={false} autoFocus/>
              </View>
              {!!error&&<Text style={styles.error} accessibilityRole="alert">{error}</Text>}
              <Pressable accessibilityRole="button" onPress={()=>submit()} style={styles.primary}>
                <Text style={type.button}>Verify code</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={()=>{setChallenge("");setCode("");setError("");}} style={styles.linkButton}>
                <Text style={styles.link}>Change number</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={()=>sendCode(challenge)} disabled={cooldown} style={styles.linkButton}>
                <Text style={[styles.link,cooldown&&{color:colors.muted}]}>{cooldown?"Resend available in a minute":"Resend code"}</Text>
              </Pressable>
            </> : <>
              {assistant && <>
                <View style={styles.confirm}>
                  <Pressable accessibilityRole="button" spokenLabel={false}
                    accessibilityLabel={voice.enabled?"Stop listening":"Talk to VICA"}
                    onPress={toggleVoice} disabled={!!password && !voice.enabled}
                    style={[styles.talk,!!password&&!voice.enabled&&{backgroundColor:colors.muted}]}>
                    <Ionicons name={voice.enabled?"stop":"mic-outline"} size={23} color={colors.white}/>
                    <Text style={[type.button,{fontSize:17,flexShrink:1}]}>
                      {voice.enabled?"Stop listening":"Talk to VICA"}
                    </Text>
                    {width>=360&&fontScale<=1.2 && <View style={{flex:1,maxWidth:78}}><VoiceWave height={34} active={voice.enabled}/></View>}
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Chat" accessibilityState={{expanded:chat}}
                    style={styles.chat} onPress={()=>setChat(!chat)}>
                    <Ionicons name="chatbubble-outline" size={21} color={colors.sage}/>
                    <Text style={[styles.link,{color:colors.sage}]}>Chat</Text>
                  </Pressable>
                </View>
                {voice.enabled && <Text style={type.bodyBold} accessibilityLiveRegion="polite">
                  {voice.phase==="listening"?"Listening…":voice.phase==="connecting"?"Starting microphone…":"VICA is speaking"}
                </Text>}
                {chat && <View style={[styles.field,{paddingLeft:14}]}>
                  <TextInput style={styles.message} value={message} onChangeText={setMessage}
                    placeholder="Message VICA" autoComplete="off" accessibilityLabel="Message VICA"
                    autoFocus placeholderTextColor={colors.faint} returnKeyType="send" maxLength={275}
                    onSubmitEditing={()=>handle(message)}/>
                  <Pressable spokenLabel={false} accessibilityRole="button" disabled={!message.trim()} accessibilityLabel="Send message"
                    style={styles.eye} onPress={()=>{Keyboard.dismiss();handle(message);}}>
                    <Ionicons name="arrow-up-circle" size={32} color={message.trim()?colors.cyan:colors.fieldBorder}/>
                  </Pressable>
                </View>}
                {!!voice.audioProblem && <Text style={type.sub}>{voice.audioProblem}</Text>}
                {emergency.panel}
                {checking && !emergency.active && <View style={styles.confirm}>
                  {["Yes","No"].map(word=><Pressable key={word} style={[styles.outline,{flex:1}]} accessibilityRole="button"
                    spokenLabel={false} onPress={()=>handle(word)}><Text style={styles.link}>{word}</Text></Pressable>)}
                </View>}
                {verifying && <Pressable style={styles.primary} accessibilityRole="button" onPress={()=>verify(flow,continueVoice||voice.active.current)}>
                  <Text style={type.button}>Try {protection} again</Text></Pressable>}
                <View style={styles.methods}>
                  {[false,true].map(create=>{
                    const title=create?"Create account":"Sign in";
                    const selected=create===creating;
                    return <Pressable key={title} accessibilityRole="button" accessibilityState={{selected}}
                      accessibilityLabel={selected?title+" selected":title}
                      style={[styles.method,selected&&styles.selected]}
                      onPress={()=>{if(!selected)showForm(form,{...initialAccess,creating:create,name,email});}}>
                      <Text style={[type.bodyBold,{color:selected?colors.cyan:colors.muted,textAlign:"center"}]}>{title}</Text>
                    </Pressable>;
                  })}
                </View>
              </>}
              {creating&&field("name","Your name","What should I call you?")}
              {phone?<PhoneField country={country} value={number} methodSwitch={methodSwitch()} onFocus={manualEntry}
                change={(value,region)=>{setNumber(value);setCountry(region);setError("");}}
                submit={()=>{if(!sms)passwordField.current?.focus();}}/>:
                field("email",usePhone?"Email or phone number":"Email address","you@example.com")}
              {!sms && <View style={styles.group}>
                <Text style={type.bodyBold}>Password</Text>
                <View style={styles.field}>
                  <TextInput ref={passwordField} value={password} onFocus={manualEntry} onChangeText={v=>{if(voice.active.current)manualEntry();setError("");setPassword(v);}}
                    style={styles.input} placeholder={creating?"At least 8 characters":"Enter your password"} placeholderTextColor={colors.faint}
                    secureTextEntry={!visible} autoComplete={creating?"new-password":"current-password"}
                    autoCorrect={false} autoCapitalize="none" accessibilityLabel="Password" returnKeyType="go" onSubmitEditing={()=>submit()}/>
                  <Pressable accessibilityRole="button" accessibilityLabel={visible?"Hide password":"Show password"}
                    style={styles.passwordToggle} onPress={()=>setVisible(!visible)}>
                    <Ionicons name={visible?"eye-off-outline":"eye-outline"} size={21} color={colors.cyan}/>
                    <Text style={styles.link}>{visible?"Hide":"Show"}</Text>
                  </Pressable>
                </View>
              </View>}
              {importing && !!password && password.trim().length<8 && <TextInput accessibilityLabel="New password" secureTextEntry
                placeholder="New password, at least 8 characters" value={newPassword} onChangeText={setNewPassword}
                autoComplete="new-password" style={[styles.input,styles.field]}/>}
              {!!error&&<Text style={styles.error} accessibilityRole="alert">{error}</Text>}
              {assistant && <Text style={type.sub}>{formHelp}{creating && local?" Keep your password safe. It can’t be reset.":""}</Text>}
              {continueVoice&&<Pressable accessibilityRole="button" onPress={()=>setContinueVoice(false)} style={styles.linkButton}>
                <Ionicons name="mic-off-outline" color={colors.cyan} size={21}/><Text style={styles.link}>Keep voice off after sign-in</Text>
              </Pressable>}
              <Pressable accessibilityLabel={actionTitle} accessibilityRole="button" onPress={()=>submit()} style={styles.primary}>
                <Text style={type.button}>{actionTitle}</Text><Ionicons name="arrow-forward" size={22} color={colors.white}/>
              </Pressable>
              {assistant && !creating && enrolled && <Pressable style={styles.outline} accessibilityRole="button"
                onPress={()=>verify({...initialAccess,method:"device"})}>
                <Ionicons name="finger-print-outline" size={22} color={colors.cyan}/><Text style={styles.link}>Sign in with {protection}</Text>
              </Pressable>}
              {assistant && providerButtons}
              {assistant && !!directGoogle && !emergency.active && <GoogleAccess clientId={directGoogle} prompt={googlePrompt}
                beforePrompt={()=>{if(voice.active.current)voice.end();setVisible(false);}}
                onCredential={(token,nonce)=>void run(()=>googleIdentity(token,nonce),"cloud",continueVoice)}/>}
              {!importing && <Pressable accessibilityRole="button" accessibilityState={{expanded:options}}
                accessibilityLabel="More sign-in options" style={styles.linkButton} onPress={()=>setOptions(!options)}>
                <Text style={styles.link}>More sign-in options</Text><Ionicons name={options?"chevron-up":"chevron-down"} color={colors.cyan} size={17}/>
              </Pressable>}
              {options && <>
                {!google && <Text style={type.sub}>Google sign-in isn’t connected here.</Text>}
              {creating && canEnroll&&<Pressable accessibilityRole="button" style={styles.outline}
                onPress={()=>name.trim()?verify({...flow,method:"device"}):report("Enter the name you’d like me to use first.")}>
                <Ionicons name="finger-print-outline" size={22} color={colors.cyan}/>
                <Text style={styles.link}>Create with {protection}</Text></Pressable>}
                {!local && !phone && !creating && <Pressable accessibilityRole="button" style={styles.linkButton} onPress={()=>submit(true)}>
                  <Text style={styles.link}>Email me a sign-in link</Text></Pressable>}
                {authConfigured && (!phone || smsConfigured) && <Pressable style={styles.linkButton} accessibilityRole="button"
                  onPress={()=>{setDevice(!device);showForm(form,{...initialAccess,creating,step:"password"});}}>
                  <Text style={styles.link}>{device?"Use your connected account":"Use a device account"}</Text></Pressable>}
                {old&&<Pressable style={styles.linkButton} accessibilityRole="button" onPress={()=>showForm("import")}>
                  <Text style={styles.link}>Import previous account</Text></Pressable>}
              </>}
            </>}
          </View>
          <View style={{gap:8}}>
            <Pressable accessibilityRole="button" accessibilityState={{expanded:help}} onPress={()=>setHelp(!help)}
              accessibilityLabel="Sign-in privacy" style={styles.linkButton} disabled={busy}>
              <Ionicons name="shield-checkmark-outline" color={colors.muted} size={18}/>
              <Text style={styles.note}>{assistant?"Sign-in privacy":"Microphone off"}</Text>
              <Ionicons name={help?"chevron-up":"chevron-down"} color={colors.muted} size={16}/>
            </Pressable>
            {help && <Text style={type.sub}>You can use text without the microphone. The speech setting applies to this browser, including other profiles. Your speech service may process audio online. Keep passwords out of voice and chat. Device profiles stay here. {web?"Return in the same browser at this address. Clearing site data removes access.":"Anyone enrolled in this device’s biometric settings can open its biometric profile."}</Text>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </View>;
}

const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:colors.bg},
  side:{width:"44%",backgroundColor:colors.rail,paddingVertical:35,justifyContent:"space-between"},
  sideContent:{paddingHorizontal:"11%",gap:15},
  sideTitle:{fontFamily:font.heading,fontSize:42,lineHeight:52,letterSpacing:-1.3,color:"white"},

  sideBody:{gap:32,flex:1,justifyContent:"center",paddingBottom:30},
  loading:{flex:1,alignItems:"center",justifyContent:"center",backgroundColor:colors.bg,gap:14,padding:20},
  wrap:{flexGrow:1,width:"100%",maxWidth:550,alignSelf:"center"},
  top:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:6},
  wordmark:{flexDirection:"row",gap:8,alignItems:"center"},
  brand:{fontFamily:font.heading,fontSize:18,letterSpacing:1.15,color:colors.ink},
  listen:{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7,borderRadius:12,minHeight:46,minWidth:46},
  lead:{fontFamily:font.body,color:colors.muted,fontSize:18,lineHeight:25},
  group:{gap:6},
  fieldLabel:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},
  field:{minHeight:52,flexDirection:"row",alignItems:"center",borderRadius:13,backgroundColor:colors.card,borderWidth:1,borderColor:colors.fieldBorder},
  input:{...type.body,flex:1,minWidth:0,paddingVertical:13,paddingHorizontal:14},
  message:{...type.body,flex:1,minWidth:0,paddingVertical:13,fontSize:16},
  eye:{minHeight:52,width:50,justifyContent:"center",alignItems:"center"},
  primary:{backgroundColor:colors.cyan,minHeight:56,paddingHorizontal:16,paddingVertical:10,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:10,borderRadius:13},
  outline:{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:9,paddingHorizontal:14,minHeight:54,borderWidth:1,borderColor:colors.fieldBorder,borderRadius:12,backgroundColor:colors.card},
  link:{fontFamily:font.bodyBold,fontSize:17,color:colors.cyan,flexShrink:1},
  note:{fontFamily:font.bodyBold,fontSize:15,color:colors.muted},
  linkButton:{alignItems:"center",justifyContent:"center",minHeight:44,flexDirection:"row",gap:7},
  passwordToggle:{minHeight:52,flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:12},
  methods:{flexDirection:"row",marginTop:4},
  method:{flex:1,minHeight:48,justifyContent:"center",alignItems:"center",borderBottomWidth:2,borderBottomColor:colors.cardBorder},
  selected:{borderBottomColor:colors.cyan,borderBottomWidth:3},
  talk:{flex:1,minHeight:58,gap:8,flexDirection:"row",alignItems:"center",justifyContent:"center",backgroundColor:colors.rail,paddingHorizontal:12,borderRadius:13},
  chat:{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7,paddingHorizontal:16,borderRadius:13,backgroundColor:colors.greenSoft},
  confirm:{flexDirection:"row",gap:10},
  error:{...type.bodyBold,color:colors.rose},
});
