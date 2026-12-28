import React, { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { Platform, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  getCameraInput, listCameras, resetCameraInput, selectCameraInput, subscribeCameraInput,
  type CameraInput as Source,
} from "../lib/cameraInput";
import { type } from "../theme";
import { PillButton, Row } from "./ui";

export function CameraInput() {
  const selected=useSyncExternalStore(subscribeCameraInput,getCameraInput);
  const [sources,setSources]=useState<Source[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const request=useRef<AbortController|null>(null);
  const cancel=useCallback(()=>{
    request.current?.abort();
    request.current=null;
    setBusy(false);
    setSources([]);
    setMessage("");
  },[]);
  useFocusEffect(useCallback(()=>{
    if(Platform.OS!=="web")return;
    const hide=()=>{if(document.hidden)cancel();};
    document.addEventListener("visibilitychange",hide);
    return ()=>{document.removeEventListener("visibilitychange",hide);cancel();};
  },[cancel]));

  if(Platform.OS!=="web")return <Text style={type.body}>Open VICA in a web browser to choose a connected camera.</Text>;
  const devices=typeof navigator!=="undefined" ? navigator.mediaDevices : undefined;
  if(!devices?.getUserMedia)return <Text style={type.body}>Camera access needs a secure browser. You can still read saved photos.</Text>;
  if(!devices.enumerateDevices || (devices.getSupportedConstraints && !devices.getSupportedConstraints().deviceId)) {
    return <>
      <Text style={type.body}>This browser can’t choose cameras. You can use the default camera for Detect and Read.</Text>
      {selected&&<PillButton label="Use default camera" height={48} kind="soft" onPress={resetCameraInput}/>}
    </>;
  }
  async function find(){
    if(request.current || document.hidden || !devices)return;
    const current=new AbortController();
    request.current=current;
    setBusy(true);setSources([]);setMessage("");
    try{
      const items=await listCameras(devices,current.signal);
      if(current.signal.aborted)return;
      setSources(items);
      if(!items.length)setMessage("No cameras found. Check the connection and camera permission.");
    }catch(error){
      if(current.signal.aborted)return;
      setMessage((error as Error).name==="NotAllowedError"
        ?"Camera permission is off. Allow camera access in your browser and retry."
        :"Couldn’t list cameras. Reconnect the camera or use the default.");
    }finally{
      if(!current.signal.aborted){setBusy(false);request.current=null;}
    }
  }

  return <View style={{gap:10}}>
    <Text style={type.bodyBold} accessibilityLiveRegion="polite">{selected?.label || "Default camera"}</Text>
    <Text style={type.sub}>Detect and Read can use NAVI-BI if your device lists it as a camera. Finding cameras may turn on video briefly.</Text>
    {busy ? <PillButton label="Cancel camera search" height={48} kind="soft" onPress={cancel}/> :
      <PillButton label={sources.length?"Refresh cameras":"Find cameras"} height={48} kind="soft" onPress={find}/>}
    {!!message&&<Text style={type.body} accessibilityRole="alert">{message}</Text>}
    {sources.map(source=><Row key={source.id} title={source.label} selected={selected?.id===source.id}
      onPress={()=>{cancel();selectCameraInput(source);}}/>)}
    {selected&&<PillButton label="Use default camera" height={48} kind="soft" onPress={()=>{cancel();resetCameraInput();}}/>}
  </View>;
}
