import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Card, PillButton, ScreenHeader } from "../components/ui";
import { getState, setState, subscribe } from "../lib/store";
import { checkMessage } from "../lib/safety";
import { speak } from "../lib/speech";
import { colors, space, type } from "../theme";

export default function Safety() {
  const at=useSyncExternalStore(subscribe,()=>getState().profile.checkInAt);
  const [now,setNow]=useState(Date.now);
  const [message,setMessage]=useState("");
  const [result,setResult]=useState("");
  const [notice,setNotice]=useState("");
  useEffect(()=>{
    if(!at)return;
    const id=setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(id);
  },[at]);
  useFocusEffect(React.useCallback(()=>()=>{setMessage("");setResult("");},[]));
  function schedule(minutes:number) {
    const time=Date.now();
    setNow(time);
    setState(s=>({profile:{...s.profile,checkInAt:minutes?time+minutes*60000:undefined}}));
    const reply=minutes ? "I’ll check in with you in "+minutes+" minute"+(minutes===1?"":"s")+". Keep VICA open."
      : at && at<=time ? "Thanks for checking in." : "Check-in canceled.";
    setNotice(minutes?"":reply);
    speak(reply);
  }
  function review() {
    Keyboard.dismiss();
    const text=checkMessage(message);
    setMessage("");setResult(text);
    speak(text,{private:true});
  }
  const due=!!at && at<=now;
  return <SafeAreaView edges={["top","left","right"]} style={{flex:1}}>
    <ScreenHeader title="Safety" onBack={()=>router.canGoBack()?router.back():router.replace("/home")}/>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.wrap}>
      <Card style={styles.panel}>
        <Text accessibilityRole="header" style={type.h3}>{due?"Are you OK?":"Check-in"}</Text>
        <Text style={type.body}>Keep VICA open on this screen or another tool. I’ll ask how you’re doing. No one is contacted automatically.</Text>
        {at ? <>
          <Text style={type.bodyBold} accessibilityLiveRegion="polite">
            {due?"It’s time to check in. Choose or say “I’m OK”." : "Next check-in at "+new Date(at).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}
          </Text>
          <PillButton label={due?"I’m OK":"Cancel check-in"} kind={due?"primary":"soft"} onPress={()=>schedule(0)} />
        </> : <>
          <View style={styles.times}>{[1,5,15,30].map(n=><PillButton key={n} label={n+" min"} style={styles.time}
            kind="outline" onPress={()=>schedule(n)} height={52}/>)}</View>
          {!!notice && <Text style={type.body} accessibilityLiveRegion="polite">{notice}</Text>}
        </>}
        <PillButton label="Open SOS" kind="red" onPress={()=>router.navigate("/sos")}/>
      </Card>
      <Card style={styles.panel}>
        <Text style={type.h3} accessibilityRole="header">Check for scams</Text>
        <Text style={type.body}>Paste a message without personal details or codes. I’ll look for common warning signs in English on this device.</Text>
        <TextInput value={message} multiline maxLength={5000} autoCorrect={false} autoComplete="off" spellCheck={false}
          placeholder="Paste a message" accessibilityLabel="Message to check" placeholderTextColor={colors.faint}
          onChangeText={value=>{setMessage(value);setResult("");}} style={styles.input}/>
        <PillButton label="Check message" onPress={review}/>
        {!!result && <Text style={type.body} accessibilityLiveRegion="polite">{result}</Text>}
      </Card>
    </ScrollView>
  </SafeAreaView>;
}
const styles=StyleSheet.create({
  wrap:{padding:space.screen,gap:16},
  panel:{gap:14,padding:16},
  times:{flexDirection:"row",flexWrap:"wrap",gap:10},
  time:{flexGrow:1,flexBasis:"44%"},
  input:{...type.body,minHeight:116,borderWidth:1,borderColor:colors.fieldBorder,borderRadius:12,padding:12,textAlignVertical:"top"},
});
