import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { type } from "../theme";
import { Pressable } from "./Pressable";
import type { GoogleAccessProps } from "./GoogleAccess";

type Identity = {
  initialize:(options:{client_id:string;nonce:string;auto_select:false;callback:(result:{credential?:string})=>void})=>void;
  renderButton:(node:HTMLElement,options:Record<string,string|number>)=>void;
  prompt:()=>void;
  cancel:()=>void;
};
type Host = Window & {google?:{accounts?:{id?:Identity}}};
const api=()=> (window as Host).google?.accounts?.id;
let script:Promise<Identity>|undefined;
function load() {
  const ready=api();
  if(ready)return Promise.resolve(ready);
  if(!script)script=new Promise<Identity>((resolve,reject)=>{
    const node=document.createElement("script");
    const fail=()=>{clearTimeout(timer);script=undefined;node.remove();reject(new Error("Google unavailable"));};
    const timer=setTimeout(fail,9000);
    node.src="https://accounts.google.com/gsi/client";
    node.async=true; node.referrerPolicy="strict-origin";
    node.onload=()=>{clearTimeout(timer);const google=api();if(google)resolve(google);else fail();};
    node.onerror=fail;
    document.head.appendChild(node);
  });
  return script;
}

export function GoogleAccess(props:GoogleAccessProps) {
  const ref=useRef<HTMLDivElement>(null);
  const latest=useRef(props);
  latest.current=props;
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [ready,setReady]=useState(false);
  const promptUsed=useRef(0);
  useEffect(()=>{
    let active=true;
    const node=ref.current;
    setReady(false);
    setFailed(false);
    if(!node)return;
    load().then(google=>{
      if(!active)return;
      const nonce=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,"0")).join("");
      let used=false;
      google.initialize({client_id:props.clientId,nonce,auto_select:false,callback(result){
        if(!active||used||!result.credential)return;
        used=true;
        latest.current.onCredential(result.credential,nonce);
      }});
      google.renderButton(node,{type:"standard",theme:"outline",size:"large",shape:"rectangular",text:"continue_with",
        width:Math.max(200,Math.min(400,Math.floor(node.clientWidth || 260)))});
      setReady(true);
    }).catch(()=>{if(active)setFailed(true);});
    function onBlur(){
      if(node?.contains(document.activeElement))latest.current.beforePrompt();
    }
    window.addEventListener("blur",onBlur);
    return ()=>{
      active=false; node.replaceChildren();
      window.removeEventListener("blur",onBlur);
      api()?.cancel();
    };
  },[props.clientId,attempt]);
  useEffect(()=>{
    if(!props.prompt){promptUsed.current=0;return;}
    if(!ready||props.prompt<=promptUsed.current)return;
    promptUsed.current=props.prompt;
    ref.current?.scrollIntoView({block:"nearest"});
    // A user may have disabled One Tap. The Google-rendered button remains.
    try { api()?.prompt(); } catch { /* use the button */ }
  },[props.prompt,ready]);
  return <View style={{alignItems:"center",gap:6}}>
    <div ref={ref} style={{width:"100%",display:"flex",justifyContent:"center"}} />
    {!ready&&!failed&&<Text style={type.sub}>Loading Google sign-in…</Text>}
    {failed&&<Pressable accessibilityRole="button" onPress={()=>setAttempt(n=>n+1)} style={{minHeight:48,justifyContent:"center"}}>
      <Text style={type.bodyBold}>Google didn’t load. Try again</Text>
    </Pressable>}
  </View>;
}
