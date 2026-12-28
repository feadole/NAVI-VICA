import React, { useSyncExternalStore } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Pressable } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { DroneMark } from "../components/DroneMark";
import { VoiceWave } from "../components/VoiceWave";
import { getAccessory,subscribeAccessory } from "../lib/accessory";
import { WaveMark } from "../components/VoiceOrb";
import { useWideWeb } from "../components/WebNavigation";
import { SpokenFeedback } from "../components/SpokenFeedback";
import { useSpokenFeedback } from "../lib/speech";
import { colors, font, space } from "../theme";
import { getState, subscribe } from "../lib/store";
import { getAccount, subscribeAuth } from "../lib/auth";
import { actions } from "../lib/actions";
import { language, introduction } from "../lib/languages";
import { greeting, salutation } from "../lib/brain";
import { editDraft, pressMic, replay, send, useConversation } from "../lib/conversation";

export default function Home() {
  const wide = useWideWeb();
  const spoken = useSpokenFeedback();
  const {height,width,fontScale} = useWindowDimensions();
  const {profile, medicines} = useSyncExternalStore(subscribe,getState);
  const account = useSyncExternalStore(subscribeAuth,getAccount);
  const voice = useConversation();
  const { labels } = language();
  const canSend = !!voice.draft.trim() && !voice.busy;
  const active = voice.enabled || voice.phase === "speaking" || voice.busy;
  const connected = useSyncExternalStore(subscribeAccessory,getAccessory).status==="connected";
  const tiny = height < 720;
  const scale = profile.textScale;
  const narrow = width / (fontScale*scale) < 355;
  // Keep navigation and emergency help one tap away even after personalization.
  const first = profile.firstTool;
  const essential = ["/navigate","/detect","/sos"];
  const fourth = actions.find(a=>a.path===first && !essential.includes(a.path))?.path ?? "/meds";
  const tools = actions.filter(a=>essential.includes(a.path)||a.path===fourth)
    .sort((a,b)=>Number(b.path===first)-Number(a.path===first));
  const pending = medicines.filter(m=>!m.takenToday).length;
  const hasMessage = voice.thread.length > 1;
  const question = hasMessage ? voice.latest : profile.language === "en" ? "How can I help today?" : introduction();
  const headline = voice.phase === "listening" ? labels.statusListening :
    voice.phase === "waiting" ? "Listening for VICA" : voice.busy ? "One moment…" :
    voice.phase === "speaking" ? labels.statusSpeaking : salutation();
  const action = active ? voice.phase === "speaking" ? "Interrupt and talk" : voice.phase==="waiting"?"Talk now":"Stop listening" : "Talk to VICA";
  const tones:Record<string,[string,string]>={
    "/detect":[colors.greenDeep,colors.greenSoft],"/navigate":[colors.terraDeep,colors.terraFaintBg],
    "/meds":[colors.amber,colors.amberSoft],"/sos":[colors.rose,colors.redFaint],
    "/care":[colors.purple,colors.purpleSoft],"/health":[colors.greenDeep,colors.greenSoft],
  };
  return <SafeAreaView style={styles.screen} edges={["top","left","right"]}>
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.content,{paddingHorizontal:width<360?14:space.screen}]}>
      {!wide&&<View style={styles.top}>
        <View style={styles.brand}>
          <WaveMark size={width<355?24:29} color={colors.sage}/>
          <Text style={[styles.wordmark,width<355&&{fontSize:15}]}>NAVI-VICA</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="NAVI-BI" accessibilityHint={connected?"Drone display connected":"Drone accessory settings"}
          style={[styles.navi,connected&&{backgroundColor:colors.greenSoft}]} onPress={()=>router.navigate("/navi-bi")}>
          <DroneMark color={connected?colors.green:colors.muted}/>
          <Text style={styles.naviText}>NAVI-BI</Text>
          {connected&&<Ionicons name="checkmark-circle" size={17} color={colors.green}/>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={account?"My account":"Sign in"} style={styles.profile}
          onPress={()=>router.push("/account")}>
          <Ionicons name="person-outline" size={22} color={colors.ink}/>
        </Pressable>
      </View>}
      <View style={[styles.hero,{marginTop:tiny?6:wide?26:14,marginBottom:tiny?8:wide?28:15}]}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={[styles.title,{fontSize:(wide?38:width<365?25:29)*scale}]}>{headline}</Text>
          {wide&&<SpokenFeedback/>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={hasMessage?"Read latest reply":"Hear greeting"}
          onPress={()=>replay(hasMessage?voice.latest:greeting())} style={styles.question}>
          <Text style={[styles.questionText,{fontSize:(wide?21:18)*scale}]} accessibilityLiveRegion="polite">{question}</Text>
          <Ionicons name="volume-high-outline" color={colors.cyan} size={21}/>
        </Pressable>
      </View>
      <View style={{gap:12}}>
        <Pressable accessibilityRole="button" accessibilityLabel={action} spokenLabel={false}
          onPress={pressMic} style={({pressed})=>[styles.talk,{minHeight:wide?128:tiny?72:88},active&&{backgroundColor:colors.sage},pressed&&styles.dim]}>
          <View pointerEvents="none" style={[styles.signal,{width:wide?"64%":narrow?"39%":"46%"}]}>
            <VoiceWave height={wide?122:tiny?61:76} active={active}/>
          </View>
          <View style={[styles.command,{maxWidth:narrow?"80%":"64%"}]}>
            <Ionicons name={active&&!["speaking","waiting"].includes(voice.phase)?"stop":"mic-outline"} size={wide?32:25} color="white"/>
            <Text style={[styles.actionText,{fontSize:(wide?24:narrow?18:20)*scale}]}>{action}</Text>
          </View>
        </Pressable>
        <View style={styles.compose}>
          <Ionicons name="chatbubble-outline" color={colors.muted} size={22}/>
          <TextInput value={voice.draft} onChangeText={editDraft} style={[styles.request,{fontSize:17*scale}]}
            returnKeyType="send" onSubmitEditing={()=>void send(voice.draft)} accessibilityLabel="Message VICA"
            placeholder={width<365?"Message VICA":"Type a message to VICA"} placeholderTextColor={colors.faint}/>
          <Pressable accessibilityRole="button" accessibilityLabel="Send message" disabled={!canSend}
            style={styles.submit} onPress={()=>void send(voice.draft)}>
            <Ionicons name="arrow-up-circle" size={34} color={canSend?colors.cyan:colors.fieldBorder}/>
          </Pressable>
        </View>
        <View style={styles.inline}>
          <Pressable accessibilityRole="button" accessibilityLabel="Live captions"
            accessibilityHint="Open captions and large text messages" onPress={()=>router.navigate("/communication")}
            style={({pressed})=>[styles.captions,pressed&&styles.dim]}>
            <Ionicons name="chatbubbles-outline" size={21} color={colors.greenDeep}/>
            <Text style={[styles.captionText,{fontSize:17*scale}]}>Live captions</Text>
          </Pressable>
          {!wide && <SpokenFeedback/>}
        </View>
      </View>
      <View style={[styles.section,{marginTop:tiny?7:wide?28:14}]}>
        <Text style={[styles.sectionTitle,{fontSize:(wide?22:19)*scale}]}>Quick actions</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="All tools" onPress={()=>router.navigate("/tools")} style={styles.all}>
          <Text style={styles.allText}>All tools</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.cyan}/>
        </Pressable>
      </View>
      <View style={styles.list}>
        {tools.map((action,i)=>{
          const label = !action.key || (action.path === "/sos" && profile.language === "en") ? action.label : labels[action.key];
          const [color,bg]=tones[action.path];
          return <Pressable key={action.path} accessibilityRole="button" accessibilityLabel={label}
            accessibilityHint={spoken?"Hold to hear the name of this tool.":undefined}
            onLongPress={spoken?()=>replay(label):undefined} onPress={()=>router.navigate(action.path)}
            style={({pressed})=>[styles.row,i>0&&styles.separator,{minHeight:wide?72:tiny?56:62},pressed&&{backgroundColor:bg}]}>
            <View style={[styles.symbol,{backgroundColor:bg}]}><Ionicons name={action.icon} size={22} color={color}/></View>
            <Text style={[styles.rowLabel,{fontSize:18*scale},action.path==="/sos"&&{color}]}>{label}</Text>
            {action.path==="/meds"&&pending>0&&<Text style={styles.pending}>{pending}</Text>}
            <Ionicons name="chevron-forward" size={18} color={colors.muted}/>
          </Pressable>;
        })}
      </View>
      {pending > 0 && fourth !== "/meds" && <Pressable accessibilityRole="button" onPress={()=>router.navigate("/meds")}
        style={{alignSelf:"center",paddingHorizontal:16,paddingVertical:12}}>
        <Text style={styles.allText}>Medicines · {pending} unchecked</Text>
      </Pressable>}
    </ScrollView>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:colors.bg},
  content:{paddingBottom:22,width:"100%",maxWidth:800,alignSelf:"center"},
  top:{flexDirection:"row",alignItems:"center",gap:10,paddingTop:12,paddingBottom:8},
  brand:{flex:1,alignItems:"center",flexDirection:"row",gap:7},
  wordmark:{fontFamily:font.heading,fontSize:17,letterSpacing:1,color:colors.ink,flexShrink:1},
  navi:{flexDirection:"row",alignItems:"center",gap:5,paddingHorizontal:5,minHeight:44,borderRadius:8},
  naviText:{fontFamily:font.bodyBold,color:colors.muted,fontSize:15},
  profile:{borderRadius:24,width:44,height:44,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:colors.fieldBorder,backgroundColor:colors.card},
  hero:{alignItems:"flex-start"},
  heading:{width:"100%",flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12},
  title:{fontFamily:font.heading,letterSpacing:-.85,color:colors.ink,flexShrink:1},
  question:{flexDirection:"row",gap:10,minHeight:44,alignItems:"center"},
  questionText:{fontFamily:font.body,color:colors.muted,flexShrink:1},
  signal:{position:"absolute",right:-6,justifyContent:"center",top:0,bottom:0},
  talk:{backgroundColor:colors.deep,borderRadius:15,overflow:"hidden",justifyContent:"center"},
  command:{paddingVertical:16,flexDirection:"row",alignItems:"center",paddingLeft:18,gap:10},
  actionText:{fontFamily:font.headingMedium,flexShrink:1,color:colors.white,letterSpacing:-.25},
  compose:{flexDirection:"row",alignItems:"center",paddingLeft:16,gap:10,borderRadius:13,backgroundColor:colors.card,borderColor:colors.fieldBorder,borderWidth:1},
  request:{flex:1,minWidth:0,minHeight:54,color:colors.ink,fontFamily:font.body},
  submit:{minHeight:54,width:50,alignItems:"center",justifyContent:"center"},
  inline:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:9,flexWrap:"wrap"},
  captions:{minHeight:46,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,paddingHorizontal:13,borderRadius:11,backgroundColor:colors.greenSoft},
  captionText:{fontFamily:font.bodyBold,color:colors.greenDeep,flexShrink:1},
  section:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:6,marginBottom:5},
  sectionTitle:{fontFamily:font.headingMedium,letterSpacing:-.35,color:colors.ink,flexShrink:1},
  all:{flexDirection:"row",gap:3,minHeight:44,alignItems:"center"},
  allText:{fontFamily:font.bodyBold,color:colors.cyan,fontSize:17},
  list:{borderRadius:14,overflow:"hidden",borderWidth:1,borderColor:colors.cardBorder,backgroundColor:colors.card},
  row:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:14,paddingHorizontal:15,paddingVertical:9},
  symbol:{width:36,height:36,borderRadius:11,alignItems:"center",justifyContent:"center"},
  separator:{borderTopWidth:1,borderColor:colors.cardBorder},
  rowLabel:{color:colors.ink,fontFamily:font.bodyBold,flex:1},
  pending:{fontSize:16,fontFamily:font.bodyBold,color:colors.amber},
  dim:{opacity:.78},
});
