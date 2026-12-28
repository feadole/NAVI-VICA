import React, { useCallback, useRef, useState, useSyncExternalStore } from "react";
import {
  Image, Platform, ScrollView, StyleSheet, Text, Vibration, View,
} from "react-native";
import { Pressable, Switch } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Path } from "react-native-svg";
import { colors, font, space, type } from "../theme";
import { Card, PillButton, Row, ScreenHeader, SectionLabel } from "../components/ui";
import { getState, setState, subscribe, type Profile } from "../lib/store";
import { useConversation } from "../lib/conversation";
import { onSpeech, speak, stop, useSpokenFeedback } from "../lib/speech";
import { modes, setups, registerCompanion, type Action, type Face } from "../lib/companion";

const initial = "How would you like to communicate?";
const modelDescription = "The NAVI-BI design includes a folding rotor, a display, cameras and a wristband. These controls use your current device. No aircraft or wristband is connected.";
function buzz() {
  if (Platform.OS === "web") return !!navigator.vibrate?.([130,90,130]);
  Vibration.vibrate(160);
  return true;
}

function Display({mode,text,large}:{mode:Face;text:string;large:boolean}) {
  const hands = mode === "hands" || mode === "both";
  const caption = mode === "text" || mode === "both";
  return <>
    <View style={styles.face}>
      {mode==="face" && <Svg viewBox="0 0 210 76" width={142} height={54} accessibilityLabel="Smiling face">
        <Path d="M49 29 Q62 3 75 29 M135 29 Q148 3 161 29 M84 47 Q105 77 126 47" stroke={colors.terra} strokeLinecap="round" fill="none" strokeWidth={6} />


      </Svg>}
      {hands && <Ionicons name="hand-left" color={colors.terra} size={caption?29:51}/>}
      {caption && <Text style={[styles.caption,large && styles.large]}>{text}</Text>}
      {hands && <Ionicons name="hand-right" color={colors.terra} size={caption?29:51}/>}
    </View>
    {!caption && <Text style={[styles.caption,large && styles.large]}>{text}</Text>}
    {hands && <Text style={type.sub}>The hand symbols are visual cues. They do not translate sign language.</Text>}
  </>;
}

export default function Companion() {
  const {profile} = useSyncExternalStore(subscribe,getState);
  const {preview,enabled} = useConversation();
  const [line,setLine] = useState(initial);
  const [checking,showCheck] = useState(false);
  const inCheck = useRef(false);
  const setChecking = (value:boolean) => { inCheck.current = value; showCheck(value); };
  const [details,setDetails] = useState(false);
  const [vibrationError,setVibrationError] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const mode = profile.faceMode || "text";
  const spoken = useSpokenFeedback();
  const audio = spoken && profile.companionVoice !== false;
  const vibrate = !!profile.companionBuzz;
  const update = (patch: Partial<Profile>) => setState(s=>({profile:{...s.profile,...patch}}));
  const top = () => scroll.current?.scrollTo({y:0,animated:false});

  const run = useCallback((action:Action) => {
    const say = (text:string) => {
      setLine(text);
      const settings = getState().profile;
      speak(text,{force:settings.companionVoice!==false,silent:settings.companionVoice===false,
        rate:settings.companionSetup==="Cognitive support" ? .85 : undefined});
    };
    if (action === "help") {
      setChecking(false);
      router.navigate("/sos");
      speak("Choose a contact to call. No one has been contacted.");
      return;
    }
    if (action === "model") { setDetails(true); top(); say(modelDescription); return; }
    if (action === "check" || action === "medication" || action === "okay") {
      top(); setDetails(false); setChecking(action === "check");
      say(action==="check"?"Are you OK?":action==="medication"?"Example reminder. Time for your medicine.":"Thank you. Check-in closed.");
      return;
    }
    if (action === "list") {
      say(setups.map((s,i)=>(i+1)+". "+s.label).join(". ")+". Say choose and the number.");
      return;
    }
    if ("setup" in action) {
      const choice = setups[action.setup];
      update({companionSetup:choice.label,faceMode:choice.mode,companionVoice:choice.audio,companionBuzz:choice.buzz});
      setChecking(false); setDetails(false); setVibrationError(false); top();
      say(choice.label + " selected.");
    } else if ("mode" in action) {
      update({faceMode:action.mode});
      if (!inCheck.current) say(modes.find(m=>m[0]===action.mode)?.[1]+" display.");
    } else {
      update(action.channel==="voice"?{companionVoice:action.enabled}:{companionBuzz:action.enabled});
      setVibrationError(false);
      if (inCheck.current) {
        if (action.channel==="vibration" && action.enabled) setVibrationError(!buzz());
        say("Are you OK?");
      } else say((action.channel==="voice"?"Voice":"Vibration")+(action.enabled?" on.":" off."));
    }
  },[]);

  useFocusEffect(useCallback(() => {
    const unregister = registerCompanion(run);
    const off = onSpeech(event => {
      if (event.private || !event.text) return;
      setLine(event.text);
      if (getState().profile.companionBuzz) setVibrationError(!buzz());
    });
    return () => {
      off(); unregister(); setChecking(false); setLine(initial);
      if (Platform.OS!=="web") Vibration.cancel();
    };
  },[run]));

  return <SafeAreaView style={{flex:1}} edges={["top","left","right"]}>
    <ScreenHeader title="NAVI-BI" onBack={()=>router.canGoBack()?router.back():router.replace("/home")}
      right={<Pressable accessibilityRole="button" accessibilityLabel={details?"Close model":"Show model"}
        onPress={()=>details?setDetails(false):run("model")} style={styles.model}>
        <Ionicons name={details?"close":"cube-outline"} size={19} color={colors.cyan}/>
        <Text style={styles.modelText}>{details?"Close":"Model"}</Text>
      </Pressable>}/>
    <ScrollView ref={scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      {details && <Card style={styles.panel}>
        <View style={styles.image}><Image source={require("../assets/images/navi-bi.png")} style={{width:"100%",height:"100%"}} resizeMode="contain"
          accessibilityLabel="NAVI-BI 3D design with a folding rotor above a smiling teal shell, a carry case and a wristband."/></View>
        <Text style={type.h3}>NAVI-BI hardware concept</Text>
        <Text style={type.body}>{modelDescription}</Text>
        <View style={[styles.image,{aspectRatio:1435/446}]}><Image source={require("../assets/images/navi-bi-fold.png")} style={{width:"100%",height:"100%"}} resizeMode="contain"
          accessibilityLabel="The rotor folds like an umbrella and the mast retracts so NAVI-BI fits in the case."/></View>
        <PillButton label="Back to companion" onPress={()=>{stop();setDetails(false);}} />
      </Card>}
      <Card style={styles.panel}>
        <Display mode={mode} text={checking?"Are you OK?":enabled&&preview?preview:line} large={profile.companionSetup==="Deafblind"}/>
        {checking ? <>
          <PillButton kind="green" label="I’m okay" onPress={()=>run("okay")}/>
          <PillButton kind="red" label="I need help" onPress={()=>run("help")}/>
          <Text style={type.sub}>Practice check-in. This phone won’t send a photo or message.</Text>
        </> : <>
          <PillButton icon={<Ionicons name="chatbubbles-outline" size={23} color={colors.white}/>}
            height={54} label="Live captions and messages" onPress={()=>router.navigate("/communication")}/>
          <PillButton kind="soft" height={52} label="Set a check-in" onPress={()=>router.navigate("/safety")}/>
          <PillButton kind="soft" height={52} label="My medicines" onPress={()=>router.navigate("/meds")}/>
        </>}
      </Card>
      <Card style={styles.panel}>
        <SectionLabel>Companion display</SectionLabel>
        <View style={styles.modes}>
          {modes.map(([key,label])=><Pressable key={key} accessibilityRole="button" accessibilityLabel={label+" display"}
            accessibilityState={{selected:key===mode}} style={[styles.mode,key===mode&&styles.selected]} onPress={()=>run({mode:key})}>
            <Text style={[type.bodyBold,key===mode&&{color:colors.cyan}]}>{label}</Text>
          </Pressable>)}
        </View>
        {(["voice","vibration"] as const).map(channel=><View key={channel} style={styles.row}>
          <Text style={type.bodyBold}>{channel==="voice"?"Companion voice":"Phone vibration"}</Text>
          <Switch disabled={channel==="voice"&&!spoken} value={channel==="voice"?audio:vibrate} accessibilityLabel={channel==="voice"?"Companion voice":"Phone vibration"}
            onValueChange={enabled=>run({channel,enabled})}/>
        </View>)}
        {!spoken && <Text style={type.sub}>Speech is off. You can turn it back on in Settings.</Text>}
        {vibrationError && <Text accessibilityRole="alert" style={type.body}>This device or browser did not allow vibration.</Text>}
      </Card>
      <Text style={type.h3}>Communication setup</Text>
      <Text style={type.body}>Choose a starting point, then adjust the display, speech or vibration. Your preferences stay on this device.</Text>
      {setups.map((item,i)=><Row key={item.label} title={item.label} selected={item.label===profile.companionSetup}
        subtitle={[item.mode==="both"?"Text and hands":item.mode==="face"?"Face":i===2?"Large text":"Short text",item.audio?"voice":"silent",item.buzz?"vibration":""].filter(Boolean).join(" · ")}
        icon={<Text style={styles.modelText}>{i+1}</Text>}
        right={<Ionicons name={item.label===profile.companionSetup?"checkmark-circle":"chevron-forward"} size={22} color={colors.cyan}/>}
        onPress={()=>run({setup:i})}/>)}
      <Card style={styles.panel}>
        <SectionLabel>Test your settings</SectionLabel>
        <Text style={type.body}>See how a prompt looks and sounds. These examples don’t set a timer or contact anyone.</Text>
        <PillButton kind="soft" height={48} label="Try a check-in" onPress={()=>run("check")}/>
        <PillButton kind="soft" height={48} label="Try a medicine reminder" onPress={()=>run("medication")}/>
      </Card>
    </ScrollView>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  body:{paddingHorizontal:space.screen,paddingBottom:32,gap:14},
  panel:{padding:16,gap:12},
  model:{flexDirection:"row",gap:7,alignItems:"center",minHeight:44,borderRadius:24,paddingHorizontal:14,backgroundColor:colors.terraFaintBg},
  modelText:{color:colors.cyan,fontFamily:font.bodyBold,fontSize:17},
  image:{width:"100%",aspectRatio:1250/780,borderRadius:14,overflow:"hidden"},
  face:{borderRadius:12,borderWidth:1,borderColor:colors.cardBorder,backgroundColor:colors.terraFaintBg,minHeight:110,flexDirection:"row",padding:10,gap:8,alignItems:"center",justifyContent:"center"},
  caption:{flexShrink:1,fontFamily:font.heading,fontSize:21,textAlign:"center",color:colors.ink},
  large:{fontSize:32},
  row:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",minHeight:44},
  modes:{flexDirection:"row",flexWrap:"wrap",gap:9},
  mode:{minHeight:47,alignItems:"center",justifyContent:"center",flexBasis:"46%",flexGrow:1,paddingHorizontal:6,borderRadius:15,borderWidth:1,borderColor:colors.fieldBorder},
  selected:{borderColor:colors.cyan,backgroundColor:colors.terraFaintBg},
});
