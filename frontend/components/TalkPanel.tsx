import React from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Path } from "react-native-svg";
import { Pressable } from "./Pressable";
import { colors, font } from "../theme";

const levels = [4,8,14,9,16,24,32,14,22,43,59,39,22,34,48,25,11,17,26,10,6];
export function TalkPanel({active, label, hint, onPress, small, accessibilityLabel}:{
  active:boolean; label:string; hint:string; onPress:()=>void; small?:boolean; accessibilityLabel?:string;
}){
  const {width,fontScale} = useWindowDimensions();
  return <Pressable onPress={onPress} spokenLabel={false} accessibilityRole="button"
    accessibilityLabel={accessibilityLabel||label} accessibilityHint={hint} accessibilityState={{busy:false}}
    style={({pressed})=>[styles.panel,active&&styles.on,{minHeight:small?84:105},pressed&&{opacity:.86}]}>
    <View style={styles.icon}><Ionicons name={active?"stop":"mic-outline"} size={active?24:29} color={colors.white}/></View>
    <View style={{flex:1,gap:3}}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.hint} numberOfLines={3}>{hint}</Text>
    </View>
    {width/fontScale >= 366 && <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width<400?68:86} height={52} viewBox="0 0 90 64">
        {levels.map((h,i)=><Path key={i} d={"M"+(3+i*4.2)+" "+(32-h/2)+"v"+h} stroke={active?"#FFFFFF":"#ABD9D2"} strokeLinecap="round" strokeWidth="2.35"/>)}
      </Svg>
    </View>}
  </Pressable>;
}
const styles = StyleSheet.create({
  panel:{flexDirection:"row",alignItems:"center",gap:13,paddingHorizontal:16,paddingVertical:14,backgroundColor:colors.deep,borderRadius:16},
  on:{backgroundColor:colors.sage},
  icon:{width:46,height:46,alignItems:"center",justifyContent:"center",borderRadius:24,backgroundColor:"#FFFFFF1D"},
  label:{fontFamily:font.headingMedium,color:colors.white,fontSize:20,lineHeight:26},
  hint:{fontFamily:font.body,color:"#DFEFFF",fontSize:15,lineHeight:20},
});
