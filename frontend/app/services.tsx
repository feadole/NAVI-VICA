import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, AppState, Keyboard, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "../components/Pressable";
import { Card, PillButton, Row, ScreenHeader } from "../components/ui";
import { endVoice, send } from "../lib/conversation";
import { getState } from "../lib/store";
import { speak, stop } from "../lib/speech";
import { findPlaces, type Place } from "../lib/walking";
import {
  addressLabel, emptyUber, newDraft, providers, registerServiceCommands, serviceAction,
  serviceLink, takeServiceRequest, type Draft, type Provider, type Service, type Stops,
} from "../lib/serviceRequests";
import { colors, radius, space, type } from "../theme";

type Matches = { results:Place[]; destination?:Place };
const setInUber = "Choose in Uber";
const services:Service[]=["ride","food"];

function prompt(draft:Draft, stops?:Stops) {
  const {kind,query,provider,pickup}=draft;
  if (kind==="food") {
    if (!query.trim()) return "What would you like to order?";
    return "I can look for "+query+" on "+provider+". Say “Open "+provider+"”. You’ll review the menu and order there.";
  }
  if (provider==="Google Maps") return "I can find taxis "+(pickup.trim()?"near "+pickup:"near you")+". Say “Open Google Maps” to see local options.";
  if (!query.trim()) return "Where would you like to go?";
  if (stops) return (stops.pickup?"From "+addressLabel(stops.pickup)+". ":"Choose your pickup in Uber. ")+
    "To "+addressLabel(stops.destination)+". Say “Open Uber” to check the fare and book, or “Edit”.";
  return (pickup.trim()?"From "+pickup+" to ":"A ride to ")+query+". Say “Check addresses” and I’ll look up "+(pickup.trim()?"both stops":"that stop")+" on Photon.";
}

export default function Services() {
  const [draft,setDraft]=useState<Draft>(()=>newDraft("ride"));
  const [stops,setStops]=useState<Stops>();
  const [matches,setMatches]=useState<Matches>();
  const [choosing,setChoosing]=useState(false);
  const [message,setMessage]=useState("");
  const [command,setCommand]=useState("");
  const [busy,setBusy]=useState(false);
  const [fallback,setFallback]=useState(false);
  const scroll=useRef<ScrollView>(null);
  const lookup=useRef<AbortController|null>(null);
  const opening=useRef(false);
  const {kind,provider}=draft;
  const ride=kind==="ride";
  const uber=provider==="Uber";
  const top=()=>scroll.current?.scrollTo({y:0,animated:false});

  function say(line:string) {
    setMessage(line);
    top();
    speak(line,{private:true});
  }

  function cancelLookup() {
    lookup.current?.abort();
    lookup.current=null;
    setBusy(false);
  }

  function start(next:Draft, announce=true) {
    cancelLookup();
    setMatches(undefined);
    setStops(undefined);
    setFallback(false);
    setChoosing(false);
    setDraft(next);
    if (announce) {
      Keyboard.dismiss();
      setCommand("");
      say(prompt(next));
    } else {
      setMessage("");
      stop();
    }
  }

  function change(field:"pickup"|"query",value:string,announce=true) {
    if (value.length>180) { say("That’s too long. Could you shorten it?"); return; }
    const next={...draft,[field]:value};
    if (field==="query" && ride) next.provider="Uber";
    start(next,announce);
  }

  function selectProvider(value:Provider) {
    if (providers[kind].includes(value)) start({...draft,provider:value});
    else start({...newDraft(ride?"food":"ride"),provider:value});
  }

  function cancel(discard=false) {
    cancelLookup();
    setCommand("");
    stop();
    if (router.canGoBack()) router.back();
    else router.replace("/home");
    if (discard) speak("I’ve cleared the draft. Cancel any existing booking or order with the provider.",{private:true});
  }

  function list(m:Matches) {
    return (m.destination?"Where should the driver pick you up? ":"Which destination? ")+
      m.results.map((place,i)=>(i+1)+". "+addressLabel(place)).join(". ")+". Say “Choose” and a number, or “Edit”.";
  }

  function review(destination:Place,pickup?:Place) {
    const confirmed={destination,pickup};
    setMatches(undefined);
    setStops(confirmed);
    say(prompt(draft,confirmed));
  }

  // Search only after the user asks to check the entered addresses. Confirm
  // pins before opening Uber. Locations never appear in internal route URLs.
  async function check(destination?:Place) {
    if (lookup.current || !uber) return;
    if (!draft.query.trim()) { say(prompt(draft)); return; }
    const value=(destination?draft.pickup:draft.query).trim();
    const search=/^(?:my )?home$/i.test(value) ? getState().profile.homeAddress?.trim() : value;
    if (!search || /^(?:(?:my |the )?(?:work|office|airport|station|hospital)|here|my location|current location)$/i.test(search)) {
      setFallback(true);
      say("I need a specific place and city. Say “"+(destination?"Pickup":"Destination")+"” and the address.");
      return;
    }
    Keyboard.dismiss();
    const controller=new AbortController();
    lookup.current=controller;
    setBusy(true);
    setMatches(undefined);
    setFallback(false);
    setChoosing(false);
    say(destination?"Looking up your pickup…":"Looking up your destination…");
    const timeout=setTimeout(()=>{
      if (lookup.current!==controller) return;
      cancelLookup();
      setFallback(true);
      say("It’s taking too long. Try again, or say “Open Uber without addresses”.");
    },12000);
    try {
      const results=await findPlaces(search,undefined,controller.signal);
      if (controller.signal.aborted) return;
      if (!results.length) {
        setFallback(true);
        say("I couldn’t match that place. Add the city or say “Open Uber without addresses”.");
        return;
      }
      const m={results,destination};
      setMatches(m);
      say(list(m));
    } catch {
      if (!controller.signal.aborted) {
        setFallback(true);
        say("I couldn’t reach the map service. Try again, or say “Open Uber without addresses”.");
      }
    } finally {
      clearTimeout(timeout);
      if (lookup.current===controller) { lookup.current=null; setBusy(false); }
    }
  }

  function choose(index:number) {
    const selected=matches?.results[index];
    if (!matches || !selected) { say(matches?list(matches):prompt(draft,stops)); return; }
    if (!matches.destination && draft.pickup.trim()) void check(selected);
    else if (!matches.destination) review(selected);
    else review(matches.destination,selected);
  }

  // A named provider action is the only handoff. A generic “yes”, a draft,
  // a location match and a spoken interim result cannot launch a provider.
  async function open(blank=false) {
    if (opening.current || busy || matches || (blank && (!fallback || !uber))) return;
    if (!blank && uber && !stops) {
      say(prompt(draft,stops)); return;
    }
    const url=blank?emptyUber:serviceLink(draft,stops);
    if (!url) {say("I couldn’t prepare that link. Edit the details and try again.");return;}
    if (AppState.currentState!=="active" || (Platform.OS==="web" && document.hidden)) return;
    opening.current=true;
    Keyboard.dismiss();
    endVoice();
    setMessage("Finish with "+provider+". I can’t check the status of a booking or order there.");
    try {
      if (Platform.OS==="web") {
        // Spoken requests may lack the browser gesture needed to open a tab.
        // Leave VICA available in the original tab when possible.
        const tab=window.open("about:blank","_blank");
        if (tab) {tab.opener=null;tab.location.replace(url);}
        else window.location.assign(url);
      } else await Linking.openURL(url);
    } catch {
      say("Couldn’t open "+provider+". Try the button again or choose another provider.");
    } finally { opening.current=false; }
  }

  const handler=useRef<(text:string,answer?:boolean)=>boolean>(()=>false);
  handler.current=(text:string,answer)=>{
    if (answer) {
      if (!draft.query.trim() && (uber || !ride) && !busy && !stops && !matches && !/^(?:okay|ok|sure|nope|maybe|go|open|can|what|who|why|how|where|when)\b/i.test(text)) change("query",text);
      else if (!busy) say(matches ? list(matches) : prompt(draft,stops));
      return true;
    }
    const a=serviceAction(text,draft);
    if (!a) return false;
    switch(a.type) {
      case "draft": start(a.draft);break;
      case "provider": selectProvider(a.provider);break;
      case "query":
      case "pickup": change(a.type,a.value);break;
      case "choose": choose(a.index);break;
      case "edit": start(draft);break;
      case "choices":
        start(draft,false);
        setChoosing(true);
        say("Choose "+providers[kind].join(" or ")+".");break;
      case "check":
        if (matches) say(list(matches));
        else if (stops || !uber) say(prompt(draft,stops));
        else void check();
        break;
      case "cancel": cancel(true);break;
      case "repeat": say(matches?list(matches):prompt(draft,stops));break;
      case "emptyUber": if (fallback && uber) void open(true);else say(prompt(draft,stops));break;
      case "open":
        if (a.provider!==provider) selectProvider(a.provider);
        else if (matches) say(list(matches));
        else void open();
        break;
    }
    return true;
  };

  const begin=useRef(start);
  begin.current=start;
  useFocusEffect(useCallback(()=>{
    begin.current(takeServiceRequest() || newDraft("ride"));
    const release=registerServiceCommands((text,answer)=>handler.current(text,answer));
    function pause() {
      if (!lookup.current) return;
      lookup.current.abort();
      lookup.current=null;
      setBusy(false);
      setMessage("Search stopped. Say “Check addresses” to try again.");
    }
    const sub=AppState.addEventListener("change",state=>{ if (state==="background") pause(); });
    const onVisibility=()=>{ if (document.hidden) pause(); };
    if (Platform.OS==="web") document.addEventListener("visibilitychange",onVisibility);
    return ()=>{
      release();
      sub.remove();
      if (Platform.OS==="web") document.removeEventListener("visibilitychange",onVisibility);
      lookup.current?.abort();
      lookup.current=null;
    };
  },[]));

  function submit() {
    if (!command.trim()) return;
    const text=command;
    setCommand("");
    Keyboard.dismiss();
    void send(text);
  }

  const input=(key:"query"|"pickup",label:string,hint:string)=>
    <View style={{gap:5}}>
      <Text style={type.bodyBold}>{label}</Text>
      <TextInput value={draft[key]} accessibilityLabel={label} autoCorrect={false} autoComplete="off"
        onChangeText={value=>change(key,value,false)} maxLength={180} placeholder={hint}
        placeholderTextColor={colors.faint} style={styles.input}/>
    </View>;

  // The address card already shows the full stops. Keep the visual hint
  // short while the speaker button still reads every address for review.
  const fullPrompt=prompt(draft,stops);
  const hint=matches ? (matches.destination?"Which pickup point?":"Which destination?")+" Say “Choose” and a number."
    : message && message!==fullPrompt ? message
    : stops ? "Are these stops right? Say “Open Uber” or “Edit”."
    : uber && draft.query.trim() ? "Say “Check addresses” to find your stops, or “Pickup” and an address."
    : fullPrompt;

  return <SafeAreaView style={styles.screen} edges={["top","left","right"]}>
    <ScreenHeader title="Rides and food" onBack={()=>cancel()}/>
    <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={styles.screen}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}>
        <View style={styles.tabs}>
          {services.map(service=><Pressable key={service} accessibilityRole="button"
            accessibilityState={{selected:kind===service}} accessibilityLabel={service==="ride"?"Ride":"Food"}
            onPress={()=>{if(kind!==service)start(newDraft(service));}}
            style={[styles.tab,service===kind&&styles.selected]}>
            <Ionicons name={service==="ride"?"car-outline":"restaurant-outline"} size={22} color={colors.cyan}/>
            <Text style={[type.bodyBold,{color:colors.cyan}]}>{service==="ride"?"Ride":"Food"}</Text>
          </Pressable>)}
        </View>

        <View style={styles.hint}>
          <Text style={[type.body,{flex:1}]} accessibilityLiveRegion="polite">
            {hint}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Read request aloud" style={styles.square} spokenLabel={false}
            onPress={()=>speak(matches?list(matches):message||prompt(draft,stops),{private:true,intentional:true})}>
            <Ionicons name="volume-high-outline" size={22} color={colors.sage}/>
          </Pressable>
        </View>

        {busy?<ActivityIndicator accessibilityLabel="Finding places" size="large" color={colors.cyan}/>:
          matches?<>{matches.results.map((place,index)=>
            <Row key={index} title={(index+1)+". "+place.name} subtitle={place.address} onPress={()=>choose(index)}/>
          )}</>:stops?<Card style={{padding:14,gap:6}}>
            <Text style={styles.caption}>Pickup</Text>
            <Text style={type.bodyBold}>{stops.pickup?addressLabel(stops.pickup):setInUber}</Text>
            <View style={styles.divider}/>
            <Text style={styles.caption}>Destination</Text>
            <Text style={type.bodyBold}>{addressLabel(stops.destination)}</Text>
          </Card>:<>
            {ride && input("pickup","Pickup",uber?setInUber:"Near me")}
            {(!ride || uber) && input("query",ride?"Destination":"Dish or restaurant",ride?"Place or address and city":"What are you craving?")}
            <Pressable accessibilityRole="button" accessibilityLabel="Change provider" accessibilityState={{expanded:choosing}}
              aria-expanded={choosing} accessibilityHint={provider} style={styles.provider} onPress={()=>setChoosing(!choosing)}>
              <Text style={[type.body,{flex:1}]}>Provider</Text>
              <Text style={[type.bodyBold,{color:colors.cyan,flexShrink:1}]}>{provider}</Text>
              <Ionicons name={choosing?"chevron-up":"chevron-down"} color={colors.cyan} size={19}/>
            </Pressable>
            {choosing && providers[kind].map(name=><Row key={name} title={name} selected={provider===name}
              subtitle={name==="Google Maps"?ride?"Local taxi services":"Nearby restaurants":undefined}
              onPress={()=>selectProvider(name)}/>)}
          </>}

        {!busy && !matches && <>
          <Text style={type.sub}>{uber&&!stops?"Photon receives these places to find map matches.":
            uber?"Check your stops and fare in Uber before booking.":
            provider==="Google Maps"?"Contact a local provider to arrange your "+(ride?"ride.":"delivery."):
            "Check delivery, prices and payment with "+provider+"."}</Text>
          {uber && !stops?<PillButton label="Check addresses" onPress={()=>void check()}/>:
            <PillButton label={"Open "+provider} onPress={()=>void open()}/>}
          {fallback && uber && <PillButton label="Open Uber without addresses" kind="soft" onPress={()=>void open(true)}/>}
        </>}
        {(busy || matches || stops) && <>
          <PillButton label={busy?"Stop search":"Edit details"} kind="soft" height={48} onPress={()=>start(draft)}/>
          <Text style={type.sub}>© OpenStreetMap contributors · Photon</Text>
        </>}

        <View style={styles.command}>
          <TextInput accessibilityLabel="Message VICA" autoComplete="off" maxLength={275}
            style={[type.body,{flex:1,paddingVertical:10}]} value={command} onChangeText={setCommand}
            onSubmitEditing={submit} returnKeyType="send" placeholder="Message VICA" placeholderTextColor={colors.faint}/>
          <Pressable accessibilityRole="button" accessibilityLabel="Send message" spokenLabel={false} style={styles.square}
            onPress={submit} disabled={!command.trim()}>
            <Ionicons name="arrow-up-circle" size={31} color={command.trim()?colors.cyan:colors.fieldBorder}/>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Discard draft" style={styles.cancel} onPress={()=>cancel(true)}>
          <Text style={[type.bodyBold,{color:colors.cyan}]}>Discard draft</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:colors.bg},
  content:{paddingHorizontal:space.screen,paddingTop:4,paddingBottom:24,gap:space.gap},
  tabs:{flexDirection:"row"},
  tab:{flex:1,minHeight:48,gap:8,flexDirection:"row",alignItems:"center",justifyContent:"center",borderBottomColor:colors.cardBorder,borderBottomWidth:2},
  selected:{borderBottomWidth:3,borderBottomColor:colors.cyan},
  hint:{flexDirection:"row",alignItems:"center",gap:6,paddingLeft:14,paddingRight:6,paddingVertical:10,borderRadius:radius.card,backgroundColor:colors.greenSoft},
  square:{width:48,minHeight:48,alignItems:"center",justifyContent:"center"},
  input:{...type.body,minHeight:52,borderWidth:1,borderColor:colors.fieldBorder,borderRadius:radius.chip,paddingHorizontal:14,backgroundColor:colors.card},
  provider:{flexDirection:"row",alignItems:"center",gap:8,minHeight:48,borderBottomWidth:1,borderBottomColor:colors.cardBorder},
  caption:{...type.sub,color:colors.muted},
  divider:{height:1,backgroundColor:colors.cardBorder,marginVertical:6},
  command:{flexDirection:"row",alignItems:"center",minHeight:52,paddingLeft:14,borderWidth:1,borderColor:colors.fieldBorder,borderRadius:radius.chip,backgroundColor:colors.card},
  cancel:{alignItems:"center",justifyContent:"center",minHeight:46},
});
