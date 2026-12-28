import React from "react";
import { StyleSheet, Text } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "./Pressable";
import { useSpokenFeedback, setSpokenFeedback } from "../lib/speech";
import { colors, font } from "../theme";

export function SpokenFeedback() {
  const enabled=useSpokenFeedback();
  return <Pressable accessibilityRole="switch" accessibilityState={{checked:enabled}}
    accessibilityLabel="Spoken feedback" accessibilityHint="Automatic speech on this browser. You can always choose Listen."
    spokenLabel={false} onPress={()=>setSpokenFeedback(!enabled)}
    style={({pressed})=>[styles.choice,pressed&&{opacity:.8}]}>
    <Ionicons name={enabled?"volume-high-outline":"volume-mute-outline"} size={21} color={colors.terraDeep}/>
    <Text style={styles.label}>Speech {enabled?"on":"off"}</Text>
  </Pressable>;
}
const styles=StyleSheet.create({
  choice:{minHeight:46,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,paddingHorizontal:12,borderRadius:12,backgroundColor:colors.terraFaintBg},
  label:{fontFamily:font.bodyBold,fontSize:16,color:colors.terraDeep},
});
