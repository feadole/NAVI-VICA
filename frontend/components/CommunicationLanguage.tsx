import React,{useMemo,useState} from "react";
import {StyleSheet,Text,TextInput,View} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {Pressable} from "./Pressable";
import {colors,type} from "../theme";
import {communicationLanguages,localeLabel,localeTag,searchKey} from "../lib/communicationLanguages";
import {getState,setState} from "../lib/store";
import {language} from "../lib/languages";

function Picker({close}:{close:()=>void}) {
  const [query,search]=useState("");
  const [limit,more]=useState(6);
  const options=useMemo(()=>{
    const extra=[language().tts];
    if(typeof navigator!=="undefined")extra.push(...(navigator.languages || []));
    try {extra.push(...(globalThis.speechSynthesis?.getVoices() ?? []).map(voice=>voice.lang));} catch {}
    return communicationLanguages(extra);
  },[]);
  const key=searchKey(query);
  const tag=localeTag(query);
  const matches=options.filter(o=>o.search.includes(key));
  if(tag && !matches.some(o=>o.tag===tag)) matches.unshift({tag,label:localeLabel(tag),search:tag});
  function select(communicationLocale?:string){
    setState(s=>({profile:{...s.profile,communicationLocale}}));
    close();
  }
  return <View style={{gap:6}}>
    <Text style={type.sub}>For captions and spoken messages. Availability depends on your device. This doesn’t translate text.</Text>
    <TextInput value={query} accessibilityLabel="Find a caption language" onChangeText={text=>{search(text);more(6);}}
      placeholder="Language or code, like en-GB" placeholderTextColor={colors.faint}
      style={styles.search} autoCorrect={false} autoCapitalize="none" maxLength={70}/>
    <Pressable style={styles.control} accessibilityRole="button" onPress={()=>select()}>
      <Text style={[type.bodyBold,{color:colors.cyan}]}>Use VICA’s language · {language().label}</Text>
    </Pressable>
    {!matches.length&&<Text accessibilityLiveRegion="polite" style={type.sub}>Try another language name or code.</Text>}
    {matches.slice(0,limit).map(o=><Pressable key={o.tag} style={styles.control} accessibilityRole="button"
      accessibilityState={{selected:getState().profile.communicationLocale===o.tag}}
      accessibilityLabel={o.label} onPress={()=>select(o.tag)}>
      <Text style={[type.body,{flex:1}]}>{o.label}</Text><Text style={type.sub}>{o.tag}</Text>
    </Pressable>)}
    {matches.length>limit&&<Pressable style={styles.control} accessibilityRole="button" onPress={()=>more(limit+10)}>
      <Text style={[type.bodyBold,{color:colors.cyan}]}>More languages</Text>
    </Pressable>}
  </View>;
}

export function CommunicationLanguage({locale}:{locale?:string}){
  const [open,setOpen]=useState(false);
  return <>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} aria-expanded={open}
      accessibilityLabel={"Caption language, "+(locale?localeLabel(locale):language().label)}
      onPress={()=>setOpen(!open)} style={styles.control}>
      <Ionicons name="language" color={colors.cyan} size={22}/>
      <Text style={[type.bodyBold,{flex:1,color:colors.cyan}]}>{locale?localeLabel(locale):language().label}</Text>
      <Ionicons name={open?"chevron-up":"chevron-down"} color={colors.cyan} size={20}/>
    </Pressable>
    {open&&<Picker close={()=>setOpen(false)}/>}
  </>;
}
const styles=StyleSheet.create({
  search:{...type.body,minHeight:52,borderWidth:1,borderRadius:12,borderColor:colors.fieldBorder,paddingHorizontal:12},
  control:{minHeight:46,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:3},
});
