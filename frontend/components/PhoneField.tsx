import React, { useMemo, useRef, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "./Pressable";
import { countryOptions, internationalPhone, type Country } from "../lib/phone";
import { colors, type } from "../theme";

export function PhoneField({value,country,change,submit,methodSwitch,onFocus}: {
  methodSwitch?:React.ReactNode; onFocus?:()=>void;
  value:string; country?:Country; change:(value:string,region?:Country)=>void; submit:()=>void;
}) {
  const options = useMemo(()=>countryOptions(Intl.DateTimeFormat().resolvedOptions().locale),[]);
  const [choosing,setChoosing]=useState(false);
  const [filter,setFilter]=useState("");
  const input = useRef<TextInput>(null);
  const list = useRef<ScrollView>(null);
  const region = options.find(o=>o.country===country);
  const matches = options.filter(o=>o.search.includes(filter.toLowerCase().trim()));
  const formatted = internationalPhone(value,country);
  function close() {setChoosing(false);setFilter("");}
  return <View style={{gap:7}}>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:6}}>
      <Text style={[type.bodyBold,{flexShrink:1}]}>Phone number</Text>
      {methodSwitch}
    </View>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={"Country code"+(region?", "+region.label+" "+region.code:"")}
        accessibilityState={{expanded:choosing}} style={styles.select} onPress={()=>{onFocus?.();setChoosing(true);}}>
        <Text style={[type.bodyBold,{color:colors.cyan}]}>{region?region.country+" "+region.code:"Code"}</Text>
        <Ionicons name="chevron-down" size={16} color={colors.cyan}/>
      </Pressable>
      <TextInput ref={input} value={value} onFocus={onFocus} onChangeText={v=>{
        const complete = v.trim().startsWith("+") && internationalPhone(v);
        change(v,complete ? complete.country:country);
      }} placeholder="Phone number" accessibilityLabel="Phone number" maxLength={36} placeholderTextColor={colors.faint}
        keyboardType="phone-pad" autoComplete="tel" autoCorrect={false} returnKeyType="next" style={styles.input} onSubmitEditing={submit}/>
    </View>
    <Text style={type.sub}>{formatted?.display || (region?region.label+" ("+region.code+")":"Choose a country or enter a number starting with +.")}</Text>
    <Modal visible={choosing} animationType="none" onRequestClose={close}>
      <SafeAreaView style={{flex:1,backgroundColor:colors.bg}}>
        <View style={styles.modal}>
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:6}}>
            <Text accessibilityRole="header" style={[type.h2,{flex:1}]}>Country code</Text>
            <Pressable accessibilityRole="button" onPress={close} style={styles.close}><Text style={[type.bodyBold,{color:colors.cyan}]}>Cancel</Text></Pressable>
          </View>
          <View style={styles.row}>
            <TextInput accessibilityLabel="Search country or code" autoFocus autoCorrect={false} value={filter}
              placeholder="Country or calling code" placeholderTextColor={colors.faint} style={styles.input} onChangeText={v=>{setFilter(v);list.current?.scrollTo({y:0,animated:false});}}/>
          </View>
          <ScrollView ref={list} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {!matches.length && <Text style={type.body} accessibilityLiveRegion="polite">No match. Search by country name or code.</Text>}
            {matches.map(o=><Pressable key={o.country} accessibilityRole="button" accessibilityLabel={o.label+" "+o.code}
              accessibilityState={{selected:o.country===country}} onPress={()=>{
                change(value.trim().startsWith("+") && country!==o.country?"":value,o.country);
                close();setTimeout(()=>input.current?.focus(),90);
              }} style={[styles.option,o.country===country&&{backgroundColor:colors.terraFaintBg}]}>
              <Text style={[type.body,{flex:1}]}>{o.label}</Text><Text style={type.bodyBold}>{o.code}</Text>
            </Pressable>)}
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  </View>;
}
const styles=StyleSheet.create({
  row:{flexDirection:"row",borderWidth:1,borderColor:colors.fieldBorder,borderRadius:13,backgroundColor:colors.card,alignItems:"center"},
  input:{...type.body,minWidth:0,flex:1,paddingHorizontal:12,minHeight:55},
  select:{minHeight:54,paddingHorizontal:10,flexDirection:"row",gap:5,alignItems:"center",borderRightWidth:1,borderColor:colors.cardBorder},
  modal:{flex:1,width:"100%",maxWidth:550,alignSelf:"center",gap:16,padding:18},
  close:{minHeight:44,justifyContent:"center",paddingHorizontal:6},
  option:{flexDirection:"row",gap:12,alignItems:"center",padding:13,minHeight:56,borderBottomWidth:1,borderColor:colors.cardBorder},
});
