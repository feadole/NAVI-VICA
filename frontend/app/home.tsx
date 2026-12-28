import React, { useSyncExternalStore } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Pressable } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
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
  const small = !wide || height < 810 || active;
  const tiny = height < 680;
  const scale = profile.textScale;
  const oneColumn = width / (fontScale*scale) < 301;
  const first = profile.firstTool;
  const tools = [...actions].sort((a,b)=>Number(b.path===first)-Number(a.path===first));
  const pending = medicines.filter(m=>!m.takenToday).length;
  const hasMessage = voice.thread.length > 1;
  const question = hasMessage ? voice.latest : profile.language === "en" ? "How can I help today?" : introduction();
  const headline = voice.phase === "listening" ? labels.statusListening :
    voice.phase === "waiting" ? "Listening for VICA" : voice.busy ? "One moment…" :
    voice.phase === "speaking" ? labels.statusSpeaking : salutation();
  const action = active ? voice.phase === "speaking" ? "Interrupt and talk" : "Stop listening" : "Talk to VICA";
  return (
    <SafeAreaView style={styles.screen} edges={["top","left","right"]}>
      {!wide && <View style={[styles.top, width<355 && {paddingHorizontal:12,gap:6,paddingTop:6}]}>
        <View style={styles.brand}>
          <WaveMark size={width<355?24:30} color={colors.cyan} />
          <Text style={[styles.wordmark,width<355&&{fontSize:15}]}>NAVI-VICA</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="NAVI-BI" onPress={()=>router.push("/navi-bi")}
          style={({pressed})=>[styles.navi,pressed&&styles.dim]}>
          <Text style={styles.naviText}>NAVI-BI</Text>
          <Ionicons name="chevron-forward" color={colors.cyan} size={15} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={account?"My account":"Sign in"} style={styles.profile}
          onPress={()=>router.push("/account")}>
          <Ionicons name={account?"person":"person-outline"} size={21} color={colors.ink}/>
        </Pressable>
      </View>}
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={[styles.hero,{paddingVertical:tiny?0:small?12:20}]}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={[styles.title,{fontSize:(wide?30:width<365?23:26)*scale}]}>{headline}</Text>
            {wide && <SpokenFeedback/>}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={hasMessage?"Read latest reply":"Hear greeting"}
            onPress={()=>replay(hasMessage?voice.latest:greeting())} style={styles.question}>
            <Text style={[styles.questionText,{fontSize:18*scale}]} accessibilityLiveRegion="polite">{question}</Text>
            <Ionicons name="volume-high-outline" color={colors.cyan} size={21}/>
          </Pressable>
          <View style={{width:"100%",paddingHorizontal:space.screen,paddingTop:tiny?4:8}}>
            <View style={styles.compose}>
              <Ionicons name="chatbubble-outline" color={colors.muted} size={22}/>
              <TextInput value={voice.draft} onChangeText={editDraft} style={styles.request}
                returnKeyType="send" onSubmitEditing={()=>void send(voice.draft)}
                accessibilityLabel="Message VICA" placeholder={width<365?"Message VICA":"Type a message to VICA"} placeholderTextColor={colors.faint}/>
              <Pressable accessibilityRole="button" accessibilityLabel="Send message" disabled={!canSend}
                style={styles.submit} onPress={()=>void send(voice.draft)}>
                <Ionicons name="arrow-up-circle" size={34} color={canSend?colors.cyan:colors.fieldBorder}/>
              </Pressable>
            </View>
            <View style={[styles.choices, (oneColumn || width / (scale*fontScale)<350) && {flexDirection:"column"}]}>
              <Pressable accessibilityRole="button" accessibilityLabel={action} spokenLabel={false}
                onPress={pressMic} style={({pressed})=>[styles.choice,{backgroundColor:active?"#112E56":colors.cyan},pressed&&styles.dim]}>
                <Ionicons name={active?"stop":"mic-outline"} size={23} color={colors.white}/>
                <Text style={[styles.choiceText,{color:colors.white,fontSize:17*scale}]}>{action}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Live captions"
                accessibilityHint="Open captions and large text messages" onPress={()=>router.navigate("/communication")}
                style={({pressed})=>[styles.choice,styles.captions,pressed&&styles.dim]}>
                <Ionicons name="chatbubbles-outline" size={23} color={colors.terraDeep}/>
                <Text style={[styles.choiceText,{fontSize:17*scale}]}>Live captions</Text>
              </Pressable>
            </View>
          </View>
        </View>
        <View style={styles.tools}>
          <View style={styles.section}>
            <Text style={[styles.sectionTitle,{fontSize:19*scale}]}>Quick actions</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="All tools" onPress={()=>router.navigate("/tools")} style={styles.all}>
              <Text style={styles.allText}>All tools</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.cyan} />
            </Pressable>
          </View>
          <View style={styles.grid}>
            {tools.map(action=>{
              const label = !action.key || (action.path === "/sos" && profile.language === "en") ? action.label : labels[action.key];
              return (
                <Pressable key={action.path} accessibilityRole="button" accessibilityLabel={label}
                  accessibilityHint={spoken?"Hold to hear the name of this tool.":undefined}
                  onLongPress={spoken?()=>replay(label):undefined} onPress={()=>router.navigate(action.path)}
                  style={({pressed})=>[styles.tile,{flexBasis:oneColumn?"100%":"45%",minHeight:tiny?65:small?79:98,
                    padding:tiny?8:small?12:16,backgroundColor:pressed?action.bg:colors.card}]}>
                  <View style={styles.row}>
                    <View style={[styles.symbol,{backgroundColor:action.bg,width:tiny?30:small?36:44,height:tiny?30:small?36:44}]}>
                      <Ionicons name={action.icon} size={small?22:25} color={action.color} />
                    </View>
                    {action.path==="/meds" && pending>0 ? <Text style={styles.pending}>{pending}</Text> :
                      <Ionicons name="arrow-forward" color="#8298B7" size={18} style={{transform:[{rotate:"-45deg"}]}}/>}
                  </View>
                  <Text style={[styles.tileLabel,{fontSize:(tiny?16:18)*scale},action.path==="/sos"&&{color:colors.rose}]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        {!wide && <View style={{alignSelf:"center",marginTop:14}}><SpokenFeedback/></View>}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:colors.bg},
  content:{flexGrow:1,paddingBottom:18},
  top:{flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:space.screen,paddingTop:12,paddingBottom:6},
  brand:{flex:1,alignItems:"center",flexDirection:"row",gap:8},
  wordmark:{fontFamily:font.heading,fontSize:18,letterSpacing:.5,color:colors.ink,flexShrink:1},
  navi:{flexDirection:"row",alignItems:"center",gap:3,borderRadius:10,backgroundColor:colors.card,paddingHorizontal:12,minHeight:44},
  naviText:{fontFamily:font.bodyBold,color:colors.cyan,fontSize:16},
  profile:{borderRadius:24,width:44,height:44,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:colors.fieldBorder,backgroundColor:colors.card},
  hero:{flexGrow:1,justifyContent:"center",alignItems:"flex-start"},
  heading:{width:"100%",paddingHorizontal:20,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12},
  title:{fontFamily:font.heading,letterSpacing:-.8,color:colors.ink,textAlign:"left",flexShrink:1},
  choices:{flexDirection:"row",gap:10,marginTop:12},
  choice:{flexGrow:1,flexBasis:0,minHeight:58,borderRadius:13,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,paddingVertical:10,paddingHorizontal:9},
  choiceText:{fontFamily:font.bodyBold,flexShrink:1,color:colors.terraDeep,textAlign:"center"},
  captions:{borderWidth:1.5,borderColor:colors.terra,backgroundColor:colors.terraFaintBg},
  question:{flexDirection:"row",gap:8,paddingHorizontal:20,minHeight:45,alignItems:"center",justifyContent:"center"},
  questionText:{fontFamily:font.body,color:colors.muted,textAlign:"left",flexShrink:1},
  compose:{flexDirection:"row",alignItems:"center",paddingLeft:15,gap:10,marginTop:0,borderRadius:14,backgroundColor:colors.card,borderColor:colors.fieldBorder,borderWidth:1},
  request:{flex:1,minWidth:0,minHeight:55,color:colors.ink,fontFamily:font.body,fontSize:18},
  submit:{minHeight:54,width:50,alignItems:"center",justifyContent:"center"},
  tools:{paddingHorizontal:space.screen,gap:7},
  section:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:6},
  sectionTitle:{fontFamily:font.heading,letterSpacing:-.35,color:colors.ink,flexShrink:1},
  all:{flexDirection:"row",gap:3,minHeight:44,alignItems:"center"},
  allText:{fontFamily:font.bodyBold,color:colors.cyan,fontSize:16},
  grid:{flexDirection:"row",flexWrap:"wrap",gap:10},
  tile:{flexGrow:1,gap:7,borderRadius:14,justifyContent:"space-between",borderWidth:1,borderColor:colors.cardBorder},
  row:{flexDirection:"row",justifyContent:"space-between",alignItems:"flex-start"},
  symbol:{borderRadius:10,alignItems:"center",justifyContent:"center"},
  tileLabel:{color:colors.ink,fontFamily:font.heading,letterSpacing:-.35},
  pending:{fontSize:16,fontFamily:font.bodyBold,color:colors.amber},
  dim:{opacity:.7},
});
