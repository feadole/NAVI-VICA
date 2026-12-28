// Proposed NAVI-BI display profile, documented in docs/accessory.md. A display
// reports its own protocol version. Neither its name nor a chooser selection is
// enough to indicate a connection. No flight, camera or arbitrary write API.
const serviceID = "6b6b3e59-e661-46cd-827f-137bbef51827";
const identityID = "6b6b3e5a-e661-46cd-827f-137bbef51827";
const cueID = "6b6b3e5b-e661-46cd-827f-137bbef51827";
const identity = [78,65,86,73,45,66,73,1,1]; // "NAVI-BI", version 1, display capability
const cues = Object.freeze({
  ready:1, attention:2, check:3, medicine:4, turnLeft:5, turnRight:6, arrive:7, pause:8,
});
export type AccessoryCue = keyof typeof cues;
export type AccessoryState = Readonly<{
  status:"unsupported"|"idle"|"connecting"|"connected";
  message:string;
  busy:boolean;
}>;

type Characteristic = {
  properties:{read:boolean;write:boolean};
  readValue():Promise<DataView>;
  writeValueWithResponse(value:Uint8Array):Promise<void>;
};
type Service = {getCharacteristic(id:string):Promise<Characteristic>};
type Server = {
  connected:boolean;
  connect():Promise<Server>;
  disconnect():void;
  getPrimaryService(id:string):Promise<Service>;
};
type Device = EventTarget & {gatt?:Server};
type Radio = {
  requestDevice(options:{filters:{services:string[];namePrefix:string}[]}):Promise<Device>;
};
type Link = {
  device:Device;
  server:Server;
  output?:Characteristic;
  lost:()=>void;
};
const unsupported = "Bluetooth pairing is unavailable in this browser. You can still use VICA here.";
const disconnected = "NAVI-BI disconnected. VICA is still available.";
const incompatible = "This device doesn’t support the NAVI-BI display connection.";
const connected = "NAVI-BI display connected.";

function browserRadio() {
  try {
    if (typeof window==="undefined" || !window.isSecureContext || typeof navigator==="undefined") return;
    const radio = (navigator as Navigator & {bluetooth?:Radio}).bluetooth;
    if (typeof radio?.requestDevice==="function") return radio;
  } catch { /* The embedding browser can restrict access to Bluetooth. */ }
}

export function createAccessoryLink(radio?:Radio) {
  let snapshot:AccessoryState = radio
    ? {status:"idle",message:"NAVI-BI is not connected.",busy:false}
    : {status:"unsupported",message:unsupported,busy:false};
  const listeners = new Set<()=>void>();
  let generation = 0;
  let active:Link|undefined;
  let timeout:ReturnType<typeof setTimeout>|undefined;

  function set(status:AccessoryState["status"],message:string,busy=false) {
    snapshot={status,message,busy};
    listeners.forEach(fn=>fn());
  }
  function finish(message:string) {
    ++generation;
    clearTimeout(timeout);
    const old = active;
    active=undefined;
    if (old) {
      old.device.removeEventListener("gattserverdisconnected",old.lost);
      try { old.server.disconnect(); } catch { /* Already out of range. */ }
    }
    set(radio?"idle":"unsupported",radio?message:unsupported);
  }
  async function connect() {
    if (!radio || snapshot.status!=="idle") return;
    const attempt=++generation;
    set("connecting","Choose your NAVI-BI display.",true);
    try {
      // The chooser must open in the original button activation.
      if (attempt!==generation) return;
      const device=await radio.requestDevice({filters:[{services:[serviceID],namePrefix:"NAVI-BI"}]});
      if (attempt!==generation) return;
      const server=device.gatt;
      if (!server) return finish(incompatible);
      const lost=()=>{if(attempt===generation)finish(disconnected);};
      const current:Link={device,server,lost};
      active=current;
      device.addEventListener("gattserverdisconnected",lost);
      timeout=setTimeout(()=>{
        if(attempt===generation)finish("The display didn’t respond. Try connecting again.");
      },12_000);
      set("connecting","Checking the NAVI-BI display…",true);
      if (attempt!==generation) return;
      await server.connect();
      if (attempt!==generation) {
        // A cancelled connection may still resolve after sign-out.
        if (active?.server!==server) server.disconnect();
        return;
      }
      const service=await server.getPrimaryService(serviceID);
      if (attempt!==generation) return;
      const info=await service.getCharacteristic(identityID);
      if (attempt!==generation) return;
      if (!info.properties.read) return finish(incompatible);
      const value=await info.readValue();
      if (attempt!==generation) return;
      if (value.byteLength!==identity.length || !identity.every((v,i)=>value.getUint8(i)===v))
        return finish(incompatible);
      const output=await service.getCharacteristic(cueID);
      if (attempt!==generation) return;
      if (!output.properties.write || typeof output.writeValueWithResponse!=="function") return finish(incompatible);
      if (!server.connected) return finish(disconnected);
      current.output=output;
      clearTimeout(timeout);
      set("connected",connected);
    } catch (error) {
      if (attempt!==generation) return;
      const name=error instanceof Error?error.name:"";
      if (name==="NotFoundError") return finish(active?incompatible:"No display selected.");
      if (name==="SecurityError" || name==="NotAllowedError")
        return finish("Bluetooth access was blocked. Check this site’s permissions.");
      finish("Couldn’t connect. Check Bluetooth and keep your NAVI-BI display nearby.");
    }
  }
  async function send(cue:AccessoryCue) {
    if (!active?.output || snapshot.busy || snapshot.status!=="connected" ||
        typeof cue!=="string" || !Object.prototype.hasOwnProperty.call(cues,cue)) return;
    if (!active.server.connected) return finish(disconnected);
    const current=active;
    const output=active.output;
    set("connected","Sending a display signal…",true);
    if (current!==active) return;
    timeout=setTimeout(()=>{
      if(current===active)finish("Display response timed out. Connect again to retry.");
    },5000);
    try {
      await output.writeValueWithResponse(new Uint8Array([1,cues[cue]]));
      if (active!==current) return;
      clearTimeout(timeout);
      if (!current.server.connected) return finish(disconnected);
      set("connected","Display signal sent.");
    } catch {
      if (active===current) finish("Couldn’t confirm the display signal. Connect again to retry.");
    }
  }
  return {
    connect, send,
    disconnect() {
      if (snapshot.status==="connected" || snapshot.status==="connecting") finish(disconnected);
    },
    get:()=>snapshot,
    subscribe(fn:()=>void) { listeners.add(fn); return ()=>{listeners.delete(fn);}; },
  };
}

const link = createAccessoryLink(browserRadio());
export const getAccessory=link.get;
export const subscribeAccessory=link.subscribe;
export const connectAccessory=link.connect;
export const disconnectAccessory=link.disconnect;
export const sendAccessoryCue=link.send;
