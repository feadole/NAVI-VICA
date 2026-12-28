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
import { Card, PillButton, Row, ScreenHeader } from "../components/ui";
import { Disclosure } from "../components/Disclosure";
import { getState, setState, subscribe, type Profile } from "../lib/store";
import { CameraInput } from "../components/CameraInput";
import {getCameraInput,subscribeCameraInput} from "../lib/cameraInput";
import {connectAccessory,disconnectAccessory,getAccessory,sendAccessoryCue,subscribeAccessory} from "../lib/accessory";
import {signalsEnabled,setSignals,subscribeSignals} from "../lib/displaySignals";
import { speak, stop, useSpokenFeedback } from "../lib/speech";
import { modes, setups, registerCompanion, type Action, type Face } from "../lib/companion";

const initial = "Display preview";
const modelDescription = "NAVI-BI is a folding drone accessory for VICA. Its camera and display extend the app. VICA stays on your phone. The web app has no flight controls.";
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
  const display=useSyncExternalStore(subscribeAccessory,getAccessory);
  const camera=useSyncExternalStore(subscribeCameraInput,getCameraInput);
  const signals=useSyncExternalStore(subscribeSignals,signalsEnabled);
  const connected=display.status==="connected";
  const [line,setLine] = useState(initial);
  const [checking,showCheck] = useState(false);
  const inCheck = useRef(false);
  const setChecking = (value:boolean) => { inCheck.current = value; showCheck(value); };
  const [details,setDetails] = useState(false);
  const [vibrationError,setVibrationError] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const [section,setSection] = useState("");
  const [more,setMore]=useState(false);
  const group = (name:string) => ({
    scroll, open:section===name, onToggle:()=>setSection(section===name?"":name)
  });
  const mode = profile.faceMode || "text";
  const spoken = useSpokenFeedback();
  const audio = spoken && profile.companionVoice !== false;
  const vibrate = !!profile.companionBuzz;
  const update = (patch: Partial<Profile>) => setState(s=>({profile:{...s.profile,...patch}}));
  const top = () => scroll.current?.scrollTo({y:0,animated:false});

  const run = useCallback((action:Action) => {
    if(action!=="model" && action!=="help")setMore(true);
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
    if (action === "model") { setSection(""); setDetails(true); top(); say(modelDescription); return; }
    if (action === "check" || action === "medication" || action === "okay") {
      setDetails(false); setSection("test"); setChecking(action === "check");
      if(getState().profile.companionBuzz)setVibrationError(!buzz());
      say(action==="check"?"Are you OK?":action==="medication"?"Example reminder. Time for your medicine.":"Thank you. Check-in closed.");
      return;
    }
    if (action === "list") {
      setDetails(false); setSection("setup");
      say(setups.map((s,i)=>(i+1)+". "+s.label).join(". ")+". Say choose and the number.");
      return;
    }
    if ("setup" in action) {
      const choice = setups[action.setup];
      update({companionSetup:choice.label,faceMode:choice.mode,companionVoice:choice.audio,companionBuzz:choice.buzz});
      setChecking(false); setDetails(false); setSection("test"); setVibrationError(false);
      say(choice.label + " selected.");
    } else if ("mode" in action) {
      setDetails(false);
      update({faceMode:action.mode});
      if (!inCheck.current) say(modes.find(m=>m[0]===action.mode)?.[1]+" display.");
    } else {
      setDetails(false);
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
    return () => {
      unregister(); setChecking(false); setLine(initial); setDetails(false); setSection(""); setMore(false);
      if (Platform.OS!=="web") Vibration.cancel();
    };
  },[run]));

  const closeModel = () => { stop(); setDetails(false); setLine(initial); top(); };

  return <SafeAreaView style={{flex:1}} edges={["top","left","right"]}>
    <ScreenHeader title="NAVI-BI" onBack={()=>details?closeModel():router.canGoBack()?router.back():router.replace("/home")}
      right={<Pressable accessibilityRole="button" accessibilityLabel={details?"Close model":"Show model"}
        onPress={()=>details?closeModel():run("model")} style={styles.model}>
        <Ionicons name={details?"close":"cube-outline"} size={19} color={colors.cyan}/>
        <Text style={styles.modelText}>{details?"Close":"Model"}</Text>
      </Pressable>}/>
    <ScrollView ref={scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      {details ? <Card style={styles.panel}>
        <View style={styles.image}><Image source={require("../assets/images/navi-bi.png")} style={{width:"100%",height:"100%"}} resizeMode="contain"
          accessibilityLabel="NAVI-BI 3D design with a folding rotor above a smiling teal shell, a carry case and a wristband."/></View>
        <Text style={type.h3}>NAVI-BI drone</Text>
        <Text style={type.body}>{modelDescription}</Text>
        <View style={[styles.image,{aspectRatio:1435/446}]}><Image source={require("../assets/images/navi-bi-fold.png")} style={{width:"100%",height:"100%"}} resizeMode="contain"
          accessibilityLabel="The rotor folds like an umbrella and the mast retracts so NAVI-BI fits in the case."/></View>
        <PillButton label="Back to accessories" onPress={closeModel} />
      </Card> : <>
        <View style={styles.intro}>
          <Text style={[type.h3,{color:colors.white}]}>Drone accessory</Text>
          <Text style={[type.body,{color:"#E3EFEB"}]}>Use your usual VICA tools with an optional camera or display.</Text>
        </View>
        <Card style={styles.panel}>
          <Text style={type.bodyBold}>NAVI-BI display</Text>
          <Text style={type.body} accessibilityLiveRegion="polite">{display.message}</Text>
          {display.status==="idle"&&<PillButton label="Connect display" height={52} onPress={()=>void connectAccessory()}/>}
          {display.status==="connecting"&&<PillButton kind="soft" label="Cancel connection" height={52} onPress={disconnectAccessory}/>}
          {connected&&<>
            <View style={styles.row}>
              <Text style={[type.bodyBold,{flex:1}]}>Share activity signals</Text>
              <Switch accessibilityLabel="Share activity signals" value={signals} onValueChange={setSignals}/>
            </View>
            <Text style={type.sub}>Send a light cue for replies and route updates. Your words, images and location stay off the display. Hiding VICA disconnects it.</Text>
            <PillButton kind="soft" label="Test display" height={50} onPress={()=>void sendAccessoryCue("ready")}/>
            <PillButton kind="soft" label="Disconnect display" height={50} onPress={disconnectAccessory}/>
          </>}
        </Card>
        <Disclosure title="Camera input" icon="camera" value={section==="camera"?undefined:camera?.label || "Default camera"} {...group("camera")}>
          <CameraInput/>
        </Disclosure>
        <PillButton label="Use VICA" onPress={()=>router.dismissTo("/home")} kind={connected||camera?"primary":"soft"} height={52}/>
        <Disclosure title="Connection help" icon="help" {...group("help")}>
          <Text style={type.body}>The display needs a compatible Bluetooth browser and matching NAVI-BI firmware. An ordinary Bluetooth connection can’t send video here. Choose a camera that your browser recognizes separately.</Text>
          <Text style={type.body}>Keep using the app for directions, reading and calls. A display signal means to check VICA. It cannot confirm your path is clear.</Text>
          <PillButton label="All tools" kind="soft" height={50} onPress={()=>router.navigate("/tools")}/>
        </Disclosure>
        <Pressable accessibilityRole="button" accessibilityLabel="Display examples" accessibilityState={{expanded:more}} aria-expanded={more}
          style={[styles.row,{paddingHorizontal:6}]} onPress={()=>{setMore(!more);setSection("");setChecking(false);}}>
          <Text style={styles.modelText}>Display examples</Text>
          <Ionicons name={more?"chevron-up":"chevron-down"} color={colors.cyan} size={18}/>
        </Pressable>
        {more&&<>
        <Disclosure title="Display preview" icon="options-outline" {...group("display")}>
          <Text style={type.sub}>Preview on this device only. These choices do not change app speech or send data to the drone.</Text>
          <View style={styles.modes}>
            {modes.map(([key,label])=><Pressable key={key} accessibilityRole="button" accessibilityLabel={label+" display"}
              accessibilityState={{selected:key===mode}} style={[styles.mode,key===mode&&styles.selected]} onPress={()=>run({mode:key})}>
              <Text style={[type.bodyBold,key===mode&&{color:colors.cyan}]}>{label}</Text>
            </Pressable>)}
          </View>
          {(["voice","vibration"] as const).map(channel=><View key={channel} style={styles.row}>
            <Text style={[type.bodyBold,{flex:1}]}>{channel==="voice"?"Preview voice":"Phone vibration"}</Text>
            <Switch disabled={channel==="voice"&&!spoken} value={channel==="voice"?audio:vibrate} accessibilityLabel={channel==="voice"?"Preview voice":"Phone vibration"}
              onValueChange={enabled=>run({channel,enabled})}/>
          </View>)}
          {!spoken && <Text style={type.sub}>Speech is off. You can turn it back on in Settings.</Text>}
        </Disclosure>
        <Disclosure title="Preview presets" icon="people" {...group("setup")}>
          <Text style={type.body}>Choose a starting point, then adjust the display, speech or vibration. Your preferences stay on this device.</Text>
          {setups.map((item,i)=><Row key={item.label} title={item.label} selected={item.label===profile.companionSetup}
            subtitle={[item.mode==="both"?"Text and hands":item.mode==="face"?"Face":i===2?"Large text":"Short text",item.audio?"voice":"silent",item.buzz?"vibration":""].filter(Boolean).join(" · ")}
            icon={<Text style={styles.modelText}>{i+1}</Text>}
            right={<Ionicons name={item.label===profile.companionSetup?"checkmark-circle":"chevron-forward"} size={22} color={colors.cyan}/>}
            onPress={()=>run({setup:i})}/>)}
        </Disclosure>
        <Disclosure title="Test a prompt" icon="play" {...group("test")}>
          <Display mode={mode} text={checking?"Are you OK?":line} large={profile.companionSetup==="Deafblind"}/>
          <Text style={type.sub}>Example only. No timer is set and nobody is contacted.</Text>
          {vibrationError && <Text accessibilityRole="alert" style={type.body}>Vibration is unavailable here.</Text>}
          {checking ? <>
            <PillButton kind="green" label="I’m okay" onPress={()=>run("okay")}/>
            <PillButton kind="red" label="I need help" onPress={()=>run("help")}/>
          </> : <>
          <PillButton kind="soft" height={48} label="Try a check-in" onPress={()=>run("check")}/>
          <PillButton kind="soft" height={48} label="Try a medicine reminder" onPress={()=>run("medication")}/>
          </>}
        </Disclosure>
        </>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  body:{paddingHorizontal:space.screen,paddingBottom:32,paddingTop:6,gap:11},
  panel:{padding:16,gap:12},
  intro:{backgroundColor:colors.rail,padding:19,gap:6,borderRadius:14},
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
