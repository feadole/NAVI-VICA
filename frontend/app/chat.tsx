import React, { useRef, useState, useSyncExternalStore } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ScreenHeader } from "../components/ui";
import { WaveMark } from "../components/VoiceOrb";
import { colors, font, space, type } from "../theme";
import { useConversation, clearThread, editDraft, send, replay } from "../lib/conversation";
import { getState, setState, subscribe } from "../lib/store";
import { stop, useSpokenFeedback, setSpokenFeedback } from "../lib/speech";
import { queueReading } from "../lib/reading";

export default function Chat() {
  const {thread,busy,draft} = useConversation();
  const {profile} = useSyncExternalStore(subscribe,getState);
  const spoken = useSpokenFeedback();
  const replies = spoken && profile.voiceReplies !== false;
  const [clear,setClear] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const disabled = !draft.trim() || busy;
  return (
    <SafeAreaView style={{flex:1}} edges={["top"]}>
      <ScreenHeader title="Chat with VICA" onBack={()=>router.canGoBack()?router.back():router.replace("/home")}
        right={<View style={{flexDirection:"row"}}>
          <Pressable accessibilityRole="button" accessibilityLabel={!spoken?"Turn on spoken feedback and read typed replies aloud":replies?"Mute typed replies":"Read typed replies aloud"}
            onPress={()=>{if(!spoken) setSpokenFeedback(true); if(replies) stop(); setState({profile:{...profile,voiceReplies:!replies}});}} style={styles.control}>
            <Ionicons name={replies?"volume-high":"volume-mute"} color={colors.cyan} size={23}/>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Clear chat" style={styles.control} onPress={()=>setClear(!clear)}>
            <Ionicons name="trash-outline" color={colors.muted} size={21}/>
          </Pressable>
        </View>}/>
      {clear && <View style={styles.confirm}>
        <Text style={[type.body,{flex:1}]}>Clear this conversation?</Text>
        <Pressable accessibilityRole="button" style={styles.control} onPress={()=>setClear(false)}><Text style={type.bodyBold}>Cancel</Text></Pressable>
        <Pressable accessibilityRole="button" style={styles.control} onPress={()=>{clearThread();setClear(false);}}><Text style={[type.bodyBold,{color:colors.rose}]}>Clear</Text></Pressable>
      </View>}
      <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==="ios"?"padding":undefined}>
        <ScrollView ref={scroll} contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled"
          onContentSizeChange={()=>scroll.current?.scrollToEnd({animated:false})}>
          <Text style={[type.sub,{textAlign:"center"}]}>{spoken?"Type or speak to VICA.":"Automatic speech is off. Replies appear here."}</Text>
          {thread.map((m,i)=>m.from==="me" ? <View key={m.id} style={styles.mine}>
            <Text selectable style={[type.body,{color:colors.white}]}>{m.text}</Text>
          </View> : <View key={m.id} style={styles.reply}>
            <View style={styles.from}><WaveMark size={20} color={colors.cyan}/><Text style={styles.accent}>VICA</Text></View>
            <Text selectable style={type.body} accessibilityLiveRegion={replies?"none":"polite"}>{m.text}</Text>
            <View style={styles.from}>
              <Pressable accessibilityRole="button" accessibilityLabel={"Listen to reply "+(i+1)} style={styles.listen} onPress={()=>replay(m.text)}>
                <Ionicons name="volume-high-outline" size={19} color={colors.cyan}/><Text style={styles.accent}>Listen</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Open in reader" style={styles.listen}
                onPress={()=>{queueReading(m.text);router.navigate("/read");}}>
                <Ionicons name="book-outline" size={19} color={colors.cyan}/><Text style={styles.accent}>Reader</Text>
              </Pressable>
            </View>
          </View>)}
          {busy && <Text style={type.body} accessibilityLiveRegion="polite">One moment…</Text>}
          {!thread.some(m=>m.from==="me") && <View style={styles.options}>
            {["Read this","Find a pharmacy","What can you do?","Let’s talk"].map(label=>
              <Pressable key={label} accessibilityRole="button" onPress={()=>send(label)} style={styles.chip}><Text style={type.bodyBold}>{label}</Text></Pressable>)}
          </View>}
        </ScrollView>
        <View style={styles.bar}>
          <TextInput value={draft} onChangeText={editDraft} accessibilityLabel="Message to VICA" placeholder="Message VICA…"
            onSubmitEditing={()=>send(draft)} returnKeyType="send" placeholderTextColor={colors.faint} style={styles.input}/>
          <Pressable accessibilityLabel="Send message" accessibilityRole="button" disabled={disabled}
            onPress={()=>send(draft)} style={[styles.send,disabled&&{backgroundColor:colors.fieldBorder}]}>
            <Ionicons name="arrow-up" size={25} color={colors.white} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const styles=StyleSheet.create({
  control:{alignItems:"center",justifyContent:"center",minHeight:44,minWidth:44},
  messages:{padding:space.screen,gap:14},
  confirm:{flexDirection:"row",alignItems:"center",paddingHorizontal:20,gap:12},
  from:{flexDirection:"row",alignItems:"center",gap:9},
  accent:{color:colors.cyan,fontFamily:font.bodyBold,fontSize:16},
  reply:{alignSelf:"flex-start",backgroundColor:colors.card,borderWidth:1,borderColor:colors.cardBorder,borderRadius:15,borderBottomLeftRadius:6,maxWidth:"96%",paddingHorizontal:16,paddingTop:13,paddingBottom:5,gap:6},
  mine:{alignSelf:"flex-end",maxWidth:"88%",backgroundColor:colors.terra,paddingHorizontal:16,paddingVertical:12,borderRadius:15,borderBottomRightRadius:6},
  listen:{flexDirection:"row",alignItems:"center",gap:6,minHeight:44,paddingRight:9},
  options:{gap:9,flexWrap:"wrap",flexDirection:"row"},
  chip:{paddingHorizontal:14,paddingVertical:10,borderRadius:11,backgroundColor:colors.terraFaintBg,borderWidth:1,borderColor:colors.fieldBorder},
  bar:{flexDirection:"row",gap:10,alignItems:"center",paddingHorizontal:16,paddingVertical:12},
  input:{flex:1,minHeight:54,borderRadius:13,borderWidth:1,borderColor:colors.fieldBorder,paddingHorizontal:18,color:colors.ink,fontFamily:font.body,fontSize:18,backgroundColor:colors.card},
  send:{width:52,height:52,borderRadius:12,alignItems:"center",justifyContent:"center",backgroundColor:colors.cyan},
});
