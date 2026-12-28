import React, { useRef, useSyncExternalStore } from "react";
import { type ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {getState,subscribe} from "../lib/store";
import { Pressable } from "./Pressable";
import { colors, radius, type } from "../theme";

type Props = {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  value?: string;
  open: boolean;
  onToggle: () => void;
  scroll: React.RefObject<ScrollView | null>;
  children: React.ReactNode;
};

// Place directly in a ScrollView so the trigger stays visible when another
// section above it closes. Keep focus on the trigger for keyboard navigation.
export function Disclosure({title, icon, value, open, onToggle, scroll, children}: Props) {
  const scale=useSyncExternalStore(subscribe,()=>getState().profile.textScale || 1);
  const revealed = useRef(false);
  return (
    <View style={[styles.section, open && styles.open]} onLayout={({nativeEvent}) => {
      if (open && !revealed.current) {
        scroll.current?.scrollTo({ y: Math.max(0, nativeEvent.layout.y - 8), animated: false });
      }
      revealed.current = open;
    }}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={value}
        accessibilityState={{expanded:open}} aria-expanded={open} onPress={onToggle}
        spokenLabel={title + (open ? " collapsed" : " expanded")}
        style={({pressed})=>[styles.trigger, pressed && {backgroundColor: colors.terraFaintBg}]}>
        <Ionicons name={icon} size={22} color={colors.cyan}/>
        <View style={styles.label}>
          <Text style={[type.bodyBold,{fontSize:17*scale,lineHeight:24*scale}]}>{title}</Text>
          {value && <Text style={type.sub}>{value}</Text>}
        </View>
        <Ionicons name={open?"chevron-up":"chevron-down"} color={colors.cyan} size={20}/>
      </Pressable>
      {open && <View style={styles.details}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { backgroundColor:colors.card, borderRadius:radius.chip, borderWidth:1, borderColor:colors.cardBorder },
  open: { borderColor:colors.fieldBorder },
  trigger: { minHeight:58, paddingHorizontal:16, paddingVertical:10, flexDirection:"row",
    alignItems:"center", gap:12, borderRadius:radius.chip },
  label: { flex:1 },
  details: { borderTopWidth:1, borderTopColor:colors.cardBorder, gap:12, padding:12 },
});
