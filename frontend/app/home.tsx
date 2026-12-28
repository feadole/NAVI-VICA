import React, { useSyncExternalStore } from "react";
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Pressable } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { WaveMark } from "../components/VoiceOrb";
import { VoiceWave } from "../components/VoiceWave";
import { colors, font, space } from "../theme";
import { getState, subscribe } from "../lib/store";
import { getAccount, subscribeAuth } from "../lib/auth";
import { actions } from "../lib/actions";
import { language, introduction } from "../lib/languages";
import { greeting, salutation } from "../lib/brain";
import { pressMic, replay, useConversation } from "../lib/conversation";

export default function Home() {
  const {height,width,fontScale} = useWindowDimensions();
  const {profile, medicines} = useSyncExternalStore(subscribe,getState);
  const account = useSyncExternalStore(subscribeAuth,getAccount);
  const voice = useConversation();
  const { labels } = language();
  const active = voice.enabled || voice.phase === "speaking" || voice.busy;
  const small = height < 730 || active;
  const tiny = height < 625;
  const scale = profile.textScale;
  const oneColumn = width / (fontScale*scale) < 301;
  const first = profile.firstTool;
  const tools = [...actions].sort((a,b)=>Number(b.path===first)-Number(a.path===first));
  const pending = medicines.filter(m=>!m.takenToday).length;
  const hasMessage = voice.thread.length > 1;
  const question = hasMessage ? voice.latest : profile.language === "en" ? "What’s on your mind?" : introduction();
  const headline = voice.phase === "listening" ? labels.statusListening :
    voice.phase === "waiting" ? "Say “Hey VICA”" : voice.busy ? "One moment…" :
    voice.phase === "speaking" ? labels.statusSpeaking : salutation();
  return (
    <SafeAreaView style={styles.screen} edges={["top","left","right"]}>
      <View style={[styles.top, width<355 && {paddingHorizontal:12,gap:6,paddingTop:6}]}>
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
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={[styles.hero,{paddingVertical:tiny?0:small?12:20}]}>
          <Text accessibilityRole="header" style={[styles.title,{fontSize:(width<365?26:32)*scale}]}>{headline}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={hasMessage?"Read latest reply":"Hear greeting"}
            onPress={()=>replay(hasMessage?voice.latest:greeting())} style={styles.question}>
            <Text style={[styles.questionText,{fontSize:18*scale}]} numberOfLines={4}>{question}</Text>
            <Ionicons name="volume-high-outline" color={colors.cyan} size={21}/>
          </Pressable>
          <Pressable style={({pressed})=>[styles.wave,pressed&&styles.dim]}
            accessibilityRole="button" accessibilityLabel={active?"Voice control":"Start talking to VICA"}
            onPress={pressMic} spokenLabel={false}>
            <VoiceWave active={active} height={tiny?55:small?100:Math.min(170,height*.19)} />
          </Pressable>
          {!active && <Text style={styles.hint}>{tiny?"Tap the mic once to talk":"Tap the mic once to start a conversation"}</Text>}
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
              const label = action.path === "/sos" && profile.language === "en" ? "Emergency" : labels[action.key];
              return (
                <Pressable key={action.path} accessibilityRole="button" accessibilityLabel={label}
                  accessibilityHint="Hold to hear the name of this tool."
                  onLongPress={()=>replay(label)} onPress={()=>router.navigate(action.path)}
                  style={({pressed})=>[styles.tile,{flexBasis:oneColumn?"100%":"45%",minHeight:tiny?72:small?98:122,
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
  navi:{flexDirection:"row",alignItems:"center",gap:3,borderRadius:24,backgroundColor:colors.terraFaintBg,paddingHorizontal:12,minHeight:44},
  naviText:{fontFamily:font.bodyBold,color:colors.cyan,fontSize:16},
  profile:{borderRadius:24,width:44,height:44,alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:colors.fieldBorder,backgroundColor:colors.card},
  hero:{flexGrow:1,justifyContent:"center",alignItems:"center"},
  title:{fontFamily:font.heading,letterSpacing:-.9,color:colors.ink,textAlign:"center",paddingHorizontal:18},
  question:{flexDirection:"row",gap:8,paddingHorizontal:23,minHeight:45,alignItems:"center",justifyContent:"center"},
  questionText:{fontFamily:font.body,color:colors.muted,textAlign:"center",flexShrink:1},
  wave:{width:"100%"},
  hint:{textAlign:"center",fontFamily:font.body,fontSize:16,color:colors.muted,paddingHorizontal:20,paddingTop:6},
  tools:{paddingHorizontal:space.screen,gap:7},
  section:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:6},
  sectionTitle:{fontFamily:font.heading,letterSpacing:-.35,color:colors.ink,flexShrink:1},
  all:{flexDirection:"row",gap:3,minHeight:44,alignItems:"center"},
  allText:{fontFamily:font.bodyBold,color:colors.cyan,fontSize:16},
  grid:{flexDirection:"row",flexWrap:"wrap",gap:12},
  tile:{flexGrow:1,gap:7,borderRadius:21,justifyContent:"space-between",borderWidth:1,borderColor:colors.cardBorder},
  row:{flexDirection:"row",justifyContent:"space-between",alignItems:"flex-start"},
  symbol:{borderRadius:14,alignItems:"center",justifyContent:"center"},
  tileLabel:{color:colors.ink,fontFamily:font.heading,letterSpacing:-.35},
  pending:{fontSize:16,fontFamily:font.bodyBold,color:colors.amber},
  dim:{opacity:.7},
});
