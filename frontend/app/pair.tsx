import React, { useState, useSyncExternalStore } from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { colors, space, type } from "../theme";
import { Card, PillButton, ScreenHeader } from "../components/ui";
import { Pressable } from "../components/Pressable";
import { getState, subscribe } from "../lib/store";
import { readingTime } from "../lib/health";

// Keep the previous device route usable for existing bookmarks.
const filters = ["All", "Pulse", "Blood pressure"] as const;
export default function ReadingHistory() {
  const { vitalsLog } = useSyncExternalStore(subscribe, getState);
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [limit, setLimit] = useState(12);
  const entries = vitalsLog.filter(item =>
    item.source === "manual" && Number.isFinite(item.at) &&
    ((filter !== "Blood pressure" && item.pulse != null) ||
     (filter !== "Pulse" && item.sys != null && item.dia != null))
  ).reverse();

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
      <ScreenHeader title="Reading history" onBack={()=>router.canGoBack()?router.back():router.replace("/health")} />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={type.body}>Readings you entered on this device, newest first. VICA doesn’t connect to a monitor or take measurements.</Text>
        <PillButton label="Add a reading" onPress={()=>router.navigate({pathname:"/health", params:{add:"1"}})}/>
        <View style={styles.filters}>
          {filters.map(name=>{
            const selected = name === filter;
            return <Pressable key={name} accessibilityRole="button" accessibilityState={{selected}}
              accessibilityLabel={name} style={[styles.filter,selected && styles.selected]}
              onPress={()=>{setFilter(name);setLimit(12);}}>
              <Text style={[type.bodyBold,selected && {color:colors.white}]}>{name}</Text>
            </Pressable>;
          })}
        </View>
        <Text accessibilityLiveRegion="polite" style={type.bodyBold}>{entries.length ?
          entries.length + (entries.length===1?" reading":" readings") : "No readings yet for this selection."}</Text>
        {entries.slice(0,limit).map((entry,i)=><Card key={entry.at+"-"+i} style={styles.card}>
          <Text style={type.sub}>{readingTime(entry.at)}</Text>
          {filter!=="Blood pressure" && entry.pulse!=null &&
            <Text selectable style={type.bodyBold}>Pulse · {entry.pulse} bpm</Text>}
          {filter!=="Pulse" && entry.sys!=null && entry.dia!=null &&
            <Text selectable style={type.bodyBold}>Blood pressure · {entry.sys}/{entry.dia} mmHg</Text>}
        </Card>)}
        {entries.length>limit && <PillButton kind="soft" label="Show older readings" onPress={()=>setLimit(n=>n+12)}/>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles=StyleSheet.create({
  body:{padding:space.screen,gap:14},
  card:{padding:16,gap:8},
  filters:{flexDirection:"row",flexWrap:"wrap",gap:8},
  filter:{minHeight:50,justifyContent:"center",alignItems:"center",paddingHorizontal:12,borderRadius:12,
    backgroundColor:colors.card,borderColor:colors.fieldBorder,borderWidth:1,flexGrow:1},
  selected:{backgroundColor:colors.terraDeep,borderColor:colors.terraDeep},
});
