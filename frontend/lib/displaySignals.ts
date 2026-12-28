import {getAccessory,subscribeAccessory,sendAccessoryCue} from "./accessory";

// Permission is limited to this connection, never a stored account preference.
// No text, media, position, medical details or turn directions are transmitted.
let enabled=false;
const listeners=new Set<()=>void>();
export const signalsEnabled=()=>enabled;
export function subscribeSignals(listener:()=>void){
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}
export function setSignals(value:boolean){
  enabled=value && getAccessory().status==="connected";
  listeners.forEach(fn=>fn());
}
subscribeAccessory(()=>{ if(getAccessory().status!=="connected" && enabled)setSignals(false); });
export function signalDisplay(cue:"ready"|"attention"|"pause"|"arrive"){
  if(!enabled || getAccessory().busy || getAccessory().status!=="connected") return;
  if(typeof document!=="undefined" && document.hidden)return;
  void sendAccessoryCue(cue);
}
