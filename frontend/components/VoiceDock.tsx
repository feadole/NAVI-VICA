import React, { useEffect, useState } from "react";
import { Keyboard, StyleSheet, Text, View } from "react-native";
import { Pressable } from "./Pressable";
import { router, usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, font } from "../theme";
import { changeScreen, endVoice, pressMic, replay, useConversation } from "../lib/conversation";
import { useWideWeb } from "./WebNavigation";
import { language } from "../lib/languages";
import { spokenFeedback } from "../lib/speech";

export function VoiceDock() {
  const path = usePathname();
  const wide = useWideWeb();
  const insets = useSafeAreaInsets();
  const voice = useConversation();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboard(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => changeScreen(path), [path]);
  if (["/alarm","/fall","/pulse-alert","/setup","/account"].includes(path)) return null;
  const {phase, enabled} = voice;
  const speaking = phase === "speaking";
  const active = enabled || speaking || voice.busy;
  const t = language().labels;
  const dock = [
    ["/home",t.barHome,"home","home-outline"],
    ["/read",t.tileRead,"book","book-outline"],
    ["/mic","Talk","mic","mic"],
    ["/chat",t.tileChat,"chatbubble","chatbubble-outline"],
    ["/tools","Tools","grid","grid-outline"],
  ] as const;
  const ready = phase === "waiting";
  const status = phase === "thinking" ? "Thinking…" : speaking ? t.statusSpeaking : phase === "starting" ? "Connecting…"
    : ready ? "Listening for VICA" : enabled ? t.statusListening : "";
  const detail = voice.notice || voice.preview || (path !== "/home" && path !== "/chat" && active && path !== "/read" && !["/detect","/distance","/walk","/navigate","/services"].includes(path) && voice.latest);
  const action = speaking ? "Interrupt and talk" : ready ? "Talk now" : enabled || voice.busy ? "Stop listening" : "Talk to VICA";
  if ((keyboard && !active) || (wide && !active && !voice.notice)) return null;
  return (
    <View style={[styles.bar, {paddingBottom: Math.max(8,insets.bottom)}]}>
      {(active || !!voice.notice) && (
        <View style={styles.status}>
          <View style={{flex:1}}>
            {!!status && <Text style={styles.mode} accessibilityLiveRegion="polite">{status}{voice.lock ? "  ·  Screen-off mode" : ""}</Text>}
            {!!detail && <Pressable accessibilityRole="button" accessibilityLabel="View conversation" onPress={() => router.navigate("/chat")}>
              <Text numberOfLines={voice.notice ? 4 : 2} style={styles.caption}>{detail}</Text>
            </Pressable>}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={active ? "End voice session" : "Dismiss message"}
            style={styles.stop} onPress={() => endVoice()}>
            <Ionicons name={active ? "stop" : "close"} size={18} color={colors.rose} />
            <Text style={[styles.label,{color:colors.rose}]}>{active ? (["/detect","/distance","/walk"].includes(path) ? "Stop voice" : "Stop") : "Close"}</Text>
          </Pressable>
        </View>
      )}
      {!keyboard && !wide && <View accessibilityRole="tablist" style={styles.row}>
        {dock.map(([url,label,fill,outline]) => {
          if (url === "/mic") return path==="/home" ? null : (
            <View key={url} style={styles.micSlot}>
              <Pressable accessibilityRole="button" accessibilityLabel={action}
                accessibilityHint="Starts a conversation. After each reply VICA listens again. Say stop listening to end."
                onPress={pressMic} spokenLabel={false} style={({pressed}) => [styles.mic,
                  {backgroundColor:speaking ? colors.rose : enabled ? colors.mint : colors.cyan},pressed && styles.dim]}>
                <Ionicons name={speaking ? "volume-high" : enabled && !ready ? "stop" : "mic"} size={28} color={colors.white} />
              </Pressable>
            </View>
          );
          const selected = url === path;
          const color = selected ? colors.cyan : colors.muted;
          return (
            <Pressable key={url} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected}}
              onPress={() => {
                if (path === url) { if (url === "/home" && spokenFeedback()) replay(); return; }
                if (url === "/home") router.dismissTo("/home");
                else router.navigate(url);
              }} style={({pressed}) => [styles.tab,pressed && styles.dim]}>
              <Ionicons name={selected ? fill : outline} size={24} color={color} />
              <Text style={[styles.label,{color}]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>}
    </View>
  );
}

const styles=StyleSheet.create({
  bar:{backgroundColor:colors.card,borderTopWidth:1,borderColor:colors.cardBorder},
  row:{flexDirection:"row",alignItems:"center",paddingHorizontal:5,paddingTop:6,minHeight:69},
  tab:{alignItems:"center",justifyContent:"center",flex:1,gap:5,minHeight:58},
  label:{fontFamily:font.bodyBold,fontSize:14,textAlign:"center"},
  dim:{opacity:.65},
  micSlot:{width:78,alignItems:"center",justifyContent:"center"},
  mic:{borderRadius:38,width:60,height:60,alignItems:"center",justifyContent:"center",
    borderWidth:1,borderColor:"transparent"},
  status:{flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:17,paddingTop:7,paddingBottom:4},
  mode:{fontFamily:font.bodyBold,fontSize:16,color:colors.mint},
  caption:{fontFamily:font.body,fontSize:16,color:colors.ink},
  stop:{flexDirection:"row",alignItems:"center",gap:5,paddingHorizontal:12,minHeight:44,borderRadius:24,backgroundColor:colors.redFaint},
});
