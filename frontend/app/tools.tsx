import React, { useRef, useState, useSyncExternalStore } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Row, ScreenHeader } from "../components/ui";
import { Pressable } from "../components/Pressable";
import { Disclosure } from "../components/Disclosure";
import { colors, radius, space, type } from "../theme";
import { getState, subscribe } from "../lib/store";
import { language } from "../lib/languages";

export default function Tools() {
  const { profile } = useSyncExternalStore(subscribe, getState);
  const { labels } = language();
  const scroll = useRef<ScrollView>(null);
  const [section, setSection] = useState("");
  const groups = [
    { title:"Read and communicate", icon:"chatbubbles-outline", tools:[
      [labels.tileRead, "Scan, enlarge or listen to text", "/read"],
      ["Live captions and messages", "Show large text or speak a phrase", "/communication"],
      [labels.tileChat, "Type or speak to VICA", "/chat"],
      ["NAVI-BI", "Companion display and communication settings", "/navi-bi"],
    ] },
    { title:"Camera and distance", icon:"camera", tools:[
      [profile.language==="en"?"Look around":labels.tileDetect, "Describe, magnify or read a scene", "/detect"],
      ["NAVI-BI", "Drone camera and display", "/navi-bi"],
      ["Distance", "Measure a surface with a supported depth sensor", "/distance"],
    ] },
    { title:"Medicines and safety", icon:"shield-checkmark-outline", tools:[
      ["Medicines", "Review reminders and mark doses", "/meds"],
      ["Safety", "Set a check-in or check a suspicious message", "/safety"],
      ["Reading history", "Review pulse and blood pressure", "/pair"],
    ] },
    { title:"Account and family", icon:"people", tools:[
      ["Account", "Switch accounts or sign out", "/account"],
      ["Personalize", "Set a name and favorite tool", "/setup"],
      ["Family view", "Review entries on this device", "/family"],
    ] },
  ] as const;
  const next = <Ionicons name="chevron-forward" color={colors.muted} size={18}/>;
  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <ScreenHeader title="All tools" onBack={() => router.canGoBack()?router.back():router.replace("/home")} />
      <ScrollView ref={scroll} contentContainerStyle={{ padding:space.screen, paddingTop:6, gap:10 }}>
        <View style={styles.shortcuts}>
          <Pressable accessibilityRole="button" accessibilityLabel={labels.tileNav}
            onPress={()=>router.navigate("/navigate")} style={({pressed})=>[styles.shortcut, pressed && styles.pressed]}>
            <Ionicons name="navigate" color={colors.cyan} size={22}/>
            <Text style={[type.bodyBold,styles.label]}>{labels.tileNav}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={labels.tileSos} accessibilityHint="Emergency and contacts"
            onPress={()=>router.navigate("/sos")} style={({pressed})=>[styles.shortcut,styles.emergency,pressed && styles.pressed]}>
            <Ionicons name="call" color={colors.rose} size={22}/>
            <Text style={[type.bodyBold,styles.label,{color:colors.rose}]}>{labels.tileSos}</Text>
          </Pressable>
        </View>
        <Row title="Rides and food" right={next} icon={<Ionicons name="car-outline" size={22} color={colors.cyan}/>}
          onPress={()=>router.navigate("/services")} />
        <Row title="My health" right={next} icon={<Ionicons name="heart-outline" size={22} color={colors.cyan}/>}
          onPress={()=>router.navigate("/health")} />
        <Row title="Care organizer" right={next} icon={<Ionicons name="calendar-outline" size={22} color={colors.cyan}/>}
          onPress={()=>router.navigate("/care")} />
        {groups.map(({title,icon,tools})=>(
          <Disclosure key={title} title={title} icon={icon} scroll={scroll} open={section===title}
            onToggle={()=>setSection(section===title?"":title)}>
            {tools.map(([name,subtitle,path])=>(
              <Row key={path} title={name} subtitle={subtitle} right={next} onPress={()=>router.navigate(path)}/>
            ))}
          </Disclosure>
        ))}
        <Row title={labels.tileSettings} right={next} icon={<Ionicons name="settings-outline" size={22} color={colors.cyan}/>}
          onPress={()=>router.navigate("/settings")} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  shortcuts:{flexDirection:"row",flexWrap:"wrap",gap:10},
  shortcut:{flexDirection:"row",gap:8,flexBasis:120,flexGrow:1,padding:12,minHeight:58,
    alignItems:"center",justifyContent:"center",borderRadius:radius.chip,backgroundColor:colors.terraFaintBg},
  emergency:{backgroundColor:colors.redSoft},
  label:{color:colors.terraDeep,flexShrink:1},
  pressed:{opacity:.8},
});
