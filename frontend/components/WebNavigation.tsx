import React, { useSyncExternalStore } from "react";
import { getAccessory,subscribeAccessory } from "../lib/accessory";
import { DroneMark } from "./DroneMark";
import { Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router, usePathname } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { WaveMark } from "./VoiceOrb";
import { Pressable } from "./Pressable";
import { useConversation, pressMic } from "../lib/conversation";
import { language } from "../lib/languages";
import { colors, font } from "../theme";

export function useWideWeb() {
  const {width,height,fontScale}=useWindowDimensions();
  return Platform.OS==="web" && width>=990 && height>=640 && fontScale<=1.4;
}

export function WebNavigation(){
  const path=usePathname();
  const connected=useSyncExternalStore(subscribeAccessory,getAccessory).status==="connected";
  const voice=useConversation();
  const t=language().labels;
  const items=[
    ["/home",t.barHome,"home-outline"],
    ["/chat",t.tileChat,"chatbubble-outline"],
    ["/read",t.tileRead,"book-outline"],
    ["/navigate",t.tileNav,"navigate-outline"],
    ["/navi-bi","NAVI-BI","hardware-chip-outline"],
    ["/tools","All tools","grid-outline"],
  ] as const;
  const locked=["/alarm","/fall","/pulse-alert"].includes(path);
  const allowMic=path!=="/home"&&!locked && !["/setup","/account"].includes(path);
  const speaking=voice.phase==="speaking";
  const active=voice.enabled || voice.busy;
  const action=speaking?"Interrupt and talk":active?"Stop listening":"Talk to VICA";
  function item([url,label,icon]:typeof items[number] | readonly ["/settings" | "/account",string,"settings-outline" | "person-outline"]) {
    const selected=url===path || (url==="/navigate" && path==="/walk");
    return <Pressable key={url} accessibilityRole="tab" accessibilityState={{selected}} accessibilityLabel={label}
      onPress={()=>url==="/home"?router.dismissTo("/home"):router.navigate(url)}
      style={({pressed})=>[styles.link,selected&&styles.selected,pressed&&{opacity:.7}]}>
      {url==="/navi-bi"?<DroneMark size={23} color={selected?"white":"#B7D7D1"}/>:<Ionicons name={icon} size={22} color={selected?"white":"#B7D7D1"}/>}
      <Text style={[styles.label,selected&&{fontFamily:font.bodyBold,color:"white"}]}>{label}</Text>
      {url==="/navi-bi"&&connected&&<Ionicons name="checkmark-circle" size={19} color="#B7E5D2"/>}
    </Pressable>;
  }
  return <View style={styles.rail}>
    <View style={styles.brand}><WaveMark size={30} color="#B7D7D1"/><Text style={styles.name}>NAVI-VICA</Text></View>
    {!locked && <ScrollView contentContainerStyle={styles.menu} keyboardShouldPersistTaps="handled">
      <View accessibilityRole="tablist" style={{gap:3}}>{items.map(item)}</View>
      <View accessibilityRole="tablist" style={styles.account}>
        {item(["/settings","Settings","settings-outline"])}
        {item(["/account","My account","person-outline"])}
      </View>
    </ScrollView>}
    {allowMic && <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={pressMic} spokenLabel={false}
      style={({pressed})=>[styles.talk,pressed&&{opacity:.85}]}>
      <Ionicons name={speaking?"volume-high-outline":active?"stop":"mic-outline"} color={colors.terraDeep} size={24}/>
      <Text style={styles.action}>{action}</Text>
    </Pressable>}
  </View>;
}
const styles=StyleSheet.create({
  rail:{width:264,padding:16,backgroundColor:colors.rail},
  menu:{flexGrow:1,justifyContent:"space-between",gap:20},
  brand:{flexDirection:"row",alignItems:"center",paddingHorizontal:13,gap:9,paddingTop:10,paddingBottom:28},
  name:{fontFamily:font.heading,fontSize:19,letterSpacing:1.1,color:"white"},
  link:{minHeight:47,borderRadius:10,flexDirection:"row",alignItems:"center",gap:14,paddingHorizontal:14},
  selected:{backgroundColor:"#345A68"},
  label:{fontFamily:font.body,fontSize:18,color:"#E1F0EA",flexShrink:1},
  account:{borderTopWidth:1,borderTopColor:"#47636B",paddingTop:10},
  talk:{minHeight:56,backgroundColor:"#E1F0EA",padding:10,borderRadius:12,alignItems:"center",justifyContent:"center",flexDirection:"row",gap:9,marginTop:16},
  action:{fontFamily:font.bodyBold,fontSize:18,color:colors.terraDeep,flexShrink:1},
});
