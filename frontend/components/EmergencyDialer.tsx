import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, type } from "../theme";
import { emergencyCommand, emergencyNumbers, emergencyFallback, isEmergencyNumber, type EmergencyOffer } from "../lib/contactVoice";
import { conversationRequest } from "../lib/voiceCommands";
import { Pressable } from "./Pressable";

// Web browsers can reject a voice-initiated external link without reporting
// failure. The screen always includes instructions for making the call manually.
export async function openEmergencyPhone(number:string) {
  if (!isEmergencyNumber(number)) throw new Error("Unsupported emergency number");
  await Linking.openURL("tel:" + number);
}

export function EmergencyDialer({offer,onCommand,typed=false}:{
  offer?:EmergencyOffer; onCommand:(text:string)=>void; typed?:boolean;
}) {
  const [more,setMore] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  useEffect(()=>{
    setMessage("");setError("");setMore(false);
  },[offer]);
  function submit() {
    const text=conversationRequest(message.trim());
    if(!text || !emergencyCommand(text,offer)) {
      setError("Enter your local emergency number or use your phone directly.");
      return;
    }
    onCommand(text);
  }
  return <View style={styles.card}>
    <View style={styles.row}>
      <Ionicons name="call-outline" color={colors.rose} size={22}/>
      <Text style={{...type.h3,color:colors.rose,flexShrink:1}} accessibilityRole="header">
        {offer?.ambulance ? "Ambulance" : "Emergency call"}
      </Text>
    </View>
    {offer?.ambulance && <Text style={type.bodyBold} selectable>Please call an ambulance for me.</Text>}
    {offer?.number ? <>
      <Text style={type.body}>Check that {offer.number} is your local emergency number. You’ll need to complete the call on your phone.</Text>
      <Pressable accessibilityRole="button" style={styles.primary} accessibilityLabel={"Open dialer for "+offer.number}
        spokenLabel={false} onPress={()=>onCommand("confirm " + offer.number)}>
        <Text style={{...type.button,textAlign:"center"}}>Open dialer for {offer.number}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.link} onPress={()=>{setMore(false);onCommand("change number");}}>
        <Text style={styles.linkText}>Change number</Text>
      </Pressable>
    </> : <>
      <Text style={type.body}>Choose the number where you are. If unsure, use your phone’s Emergency SOS now.</Text>
      <View style={styles.row}>
        {emergencyNumbers.slice(0,3).map(([number])=>
          <Pressable key={number} style={styles.number} accessibilityRole="button" accessibilityLabel={"Select "+number}
            spokenLabel={false} onPress={()=>onCommand("call "+number)}>
            <Text style={{...type.h3,color:colors.rose}}>{number}</Text>
          </Pressable>)}
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:more}} style={styles.link} onPress={()=>setMore(!more)}>
        <Text style={styles.linkText}>{more?"Hide regions":"Numbers by region"}</Text>
        <Ionicons name={more?"chevron-up":"chevron-down"} size={18} color={colors.terraDeep}/>
      </Pressable>
      {more && emergencyNumbers.map(([number,region])=>
        <Pressable key={number} style={styles.option} accessibilityRole="button"
          accessibilityLabel={region+" "+number} spokenLabel={false} onPress={()=>onCommand("call "+number)}>
          <Text style={{...type.body,flex:1}}>{region}</Text>
          <Text style={{...type.bodyBold,color:colors.rose}}>{number}</Text>
        </Pressable>)}
    </>}
    {typed && offer && <View>
      <View style={styles.field}>
        <TextInput value={message} onChangeText={value=>{setMessage(value);setError("");}}
          onSubmitEditing={submit} autoComplete="off" autoCorrect={false} returnKeyType="send" maxLength={70}
          placeholder={offer.number?"Confirm "+offer.number+" or cancel":"Number or country"}
          placeholderTextColor={colors.faint} accessibilityLabel="Emergency request"
          style={{...type.body,minWidth:0,flex:1,paddingHorizontal:10,paddingVertical:10}}/>
        <Pressable accessibilityRole="button" accessibilityLabel="Send emergency request to VICA"
          accessibilityHint="Only VICA receives this message." spokenLabel={false}
          disabled={!message.trim()} onPress={submit} style={styles.send}>
          <Ionicons name="arrow-up-circle" size={32} color={message.trim()?colors.cyan:colors.fieldBorder}/>
        </Pressable>
      </View>
      {!!error && <Text style={{...type.bodyBold,color:colors.rose}} accessibilityRole="alert">{error}</Text>}
    </View>}
    {offer && <Pressable accessibilityRole="button" style={styles.cancel} spokenLabel={false} onPress={()=>onCommand("cancel call")}>
      <Text style={type.bodyBold}>Cancel call</Text>
    </Pressable>}
    <Text style={type.sub} accessibilityLiveRegion="polite">VICA can’t dispatch help or send your location to emergency services.</Text>
  </View>;
}

// Signed-out access does not touch the private SOS screen or its contact list.
// Keep pending approval local to this instance of the public account form.
export function useEmergencyAccess(say:(text:string)=>void) {
  const [offer,setOffer] = useState<EmergencyOffer>();
  const current = useRef<EmergencyOffer|undefined>(undefined);
  const attempt = useRef(0);
  const dismiss = useCallback(()=>{
    attempt.current++;
    current.current=undefined;
    setOffer(undefined);
  },[]);
  useEffect(()=>{
    const sub=AppState.addEventListener("change",state=>{if(state!=="active")dismiss();});
    const hidden=()=>{if(document.hidden)dismiss();};
    if(Platform.OS==="web")document.addEventListener("visibilitychange",hidden);
    return ()=>{
      attempt.current=-1;
      sub.remove();
      if(Platform.OS==="web")document.removeEventListener("visibilitychange",hidden);
    };
  },[dismiss]);
  useEffect(()=>{
    if(!offer)return;
    const timer=setTimeout(()=>{
      if(current.current===offer){
        current.current=undefined;
        setOffer(undefined);
        say("This request expired. Call your local emergency number directly.");
      }
    }, Math.max(0,offer.expires-Date.now()));
    return ()=>clearTimeout(timer);
  },[offer,say]);
  function handle(text:string) {
    const turn=emergencyCommand(conversationRequest(text),current.current);
    const id=++attempt.current;
    current.current=turn?.next;
    setOffer(turn?.next);
    if(!turn)return false;
    say(turn.prompt);
    if(turn.dial)void openEmergencyPhone(turn.dial).catch(()=>{
      if(attempt.current===id)say(emergencyFallback);
    });
    return true;
  }
  return {handle,dismiss,active:!!offer,panel:offer?<EmergencyDialer offer={offer} onCommand={handle}/>:null};
}

const styles=StyleSheet.create({
  card:{padding:14,gap:10,borderRadius:14,backgroundColor:colors.redFaint,borderColor:colors.redSoft,borderWidth:1},
  row:{flexDirection:"row",alignItems:"center",gap:8,flexWrap:"wrap"},
  number:{flexGrow:1,minWidth:66,minHeight:56,borderRadius:12,backgroundColor:colors.card,borderColor:colors.rose,
    borderWidth:1,alignItems:"center",justifyContent:"center",paddingHorizontal:6},
  primary:{backgroundColor:colors.red,minHeight:56,borderRadius:12,alignItems:"center",justifyContent:"center",padding:10},
  link:{flexDirection:"row",gap:6,alignItems:"center",justifyContent:"center",minHeight:44},
  linkText:{...type.bodyBold,color:colors.terraDeep},
  field:{flexDirection:"row",alignItems:"center",backgroundColor:colors.card,borderWidth:1,borderColor:colors.fieldBorder,borderRadius:12},
  send:{minWidth:50,minHeight:50,justifyContent:"center",alignItems:"center"},
  option:{flexDirection:"row",alignItems:"center",minHeight:48,gap:8,borderBottomWidth:1,borderBottomColor:colors.cardBorder},
  cancel:{alignItems:"center",justifyContent:"center",backgroundColor:colors.card,minHeight:48,borderRadius:12},
});
