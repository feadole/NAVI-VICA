import {test} from "node:test";
import assert from "node:assert/strict";
import {createAccessoryLink} from "../lib/accessory.ts";

const id=n=>"6b6b3e5"+n+"-e661-46cd-827f-137bbef51827";
const identity=[78,65,86,73,45,66,73,1,1];
function transport({bytes=identity,writable=true}={}){
  const traffic=[];
  const device=new EventTarget();
  const output={properties:{write:writable},async writeValueWithResponse(payload){traffic.push([...payload]);}};
  const protocol={properties:{read:true},async readValue(){return new DataView(new Uint8Array(bytes).buffer);}};
  const service={async getCharacteristic(key){
    assert.ok([id("a"),id("b")].includes(key));
    return key===id("a")?protocol:output;
  }};
  device.gatt={
    connected:false,
    async connect(){this.connected=true;return this;},
    disconnect(){this.connected=false;},
    async getPrimaryService(key){assert.equal(key,id(9));return service;},
  };
  const chooser=[];
  const radio={async requestDevice(options){chooser.push(options);return device;}};
  return {radio,device,chooser,traffic,output,protocol,link:createAccessoryLink(radio)};
}

test("no connection attempt or output on unsupported platforms or before explicit selection",async()=>{
  const unsupported=createAccessoryLink();
  await unsupported.connect();
  await unsupported.send("ready");
  assert.equal(unsupported.get().status,"unsupported");
  const {link,chooser,traffic}=transport();
  await link.send("ready");
  assert.equal(link.get().status,"idle");
  assert.equal(chooser.length,0);
  assert.deepEqual(traffic,[]);
});

test("a confirmed display accepts only fixed two-byte cues and loses its link on radio disconnect",async()=>{
  const {link,chooser,device,traffic}=transport();
  const snapshots=[];
  const off=link.subscribe(()=>snapshots.push(link.get()));
  await Promise.all([link.connect(),link.connect()]);
  assert.deepEqual(chooser,[{filters:[{services:[id(9)],namePrefix:"NAVI-BI"}]}]);
  assert.equal(link.get().status,"connected");
  assert.deepEqual(traffic,[]);
  for (const cue of ["ready","attention","check","medicine","turnLeft","turnRight","arrive","pause","location","constructor","__proto__",["medicine"],"private message"]) await link.send(cue);
  assert.deepEqual(traffic,[1,2,3,4,5,6,7,8].map(n=>[1,n]));
  device.dispatchEvent(new Event("gattserverdisconnected"));
  assert.equal(link.get().status,"idle");
  assert.equal(device.gatt.connected,false);
  await link.send("pause");
  assert.equal(traffic.length,8);
  assert.equal(chooser.length,1);
  off();
  assert.ok(snapshots.some(s=>s.status==="connecting"));
  assert.ok(snapshots.some(s=>s.status==="connected" && s.busy));
});

test("missing or unsupported identity, capability, version or acknowledged write prevents connection",async()=>{
  for (const options of [{bytes:[]},{bytes:[0,...identity.slice(1)]},{bytes:[...identity.slice(0,7),2,1]},
    {bytes:[...identity.slice(0,8),0]},{bytes:[...identity,1]},{writable:false}]) {
    const {link,traffic,device}=transport(options);
    await link.connect();
    assert.equal(link.get().status,"idle");
    assert.equal(device.gatt.connected,false);
    await link.send("ready");
    assert.deepEqual(traffic,[]);
  }
});

test("sign-out invalidates stale chooser, transport connection and handshake callbacks",async()=>{
  for (const stage of ["chooser","connect","read"]){
    const {link,radio,device,protocol,traffic}=transport();
    const gate=Promise.withResolvers();
    const started=Promise.withResolvers();
    const wait=async ()=>{started.resolve(); await gate.promise;};
    if(stage==="chooser") radio.requestDevice=async()=>{await wait();return device;};
    if(stage==="connect") device.gatt.connect=async()=>{await wait();device.gatt.connected=true;return device.gatt;};
    if(stage==="read") protocol.readValue=async()=>{await wait();return new DataView(new Uint8Array(identity).buffer);};
    const request=link.connect();
    await started.promise;
    link.disconnect();
    gate.resolve();
    await request;
    await link.send("ready");
    assert.deepEqual(traffic,[]);
    assert.equal(link.get().status,"idle");
    assert.equal(device.gatt.connected,false);
  }
});

test("a delayed write never queues duplicates, retries or updates a later session",async()=>{
  const {link,traffic,output}=transport();
  await link.connect();
  const gate=Promise.withResolvers();
  output.writeValueWithResponse=async payload=>{traffic.push([...payload]);await gate.promise;};
  const writing=link.send("ready");
  await link.send("medicine");
  assert.equal(link.get().busy,true);
  assert.deepEqual(traffic,[[1,1]]);
  link.disconnect();
  await link.connect();
  const snapshot=link.get();
  gate.reject(new Error("lost"));
  await writing;
  assert.equal(link.get(),snapshot);
  assert.equal(link.get().status,"connected");
  link.disconnect();
});

test("chooser denial and failed writes return usable messages without exposing internal errors",async()=>{
  const {link,radio,output}=transport();
  const choose=radio.requestDevice;
  radio.requestDevice=async()=>{throw new DOMException("private device","NotAllowedError");};
  await link.connect();
  assert.equal(link.get().status,"idle");
  assert.match(link.get().message,/blocked/);
  radio.requestDevice=choose;
  await link.connect();
  output.writeValueWithResponse=async()=>{throw Error("private device");};
  await link.send("check");
  assert.equal(link.get().status,"idle");
  assert.doesNotMatch(link.get().message,/private device/);
});
