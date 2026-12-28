import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getCameraInput, selectCameraInput, resetCameraInput, subscribeCameraInput, listCameras, cameraConstraints, matchesCamera,
} from "../lib/cameraInput.ts";

const lens={label:"External webcam",id:"ext"};
const item={kind:"videoinput",deviceId:lens.id,label:lens.label};
const stream=stops=>({getTracks:()=>[1,2].map(n=>({stop:()=>stops.push(n)}))});

test("an explicit camera never silently falls back to another source",()=>{
  const changes=[];
  const unsubscribe=subscribeCameraInput(()=>changes.push(getCameraInput()));
  selectCameraInput(lens);
  const request=cameraConstraints(getCameraInput());
  assert.equal(request.audio,false);
  assert.deepEqual(request.video.deviceId,{exact:"ext"});
  assert.equal(request.video.facingMode,undefined);
  assert.ok(matchesCamera(lens,{getSettings:()=>({deviceId:"ext"})}));
  assert.equal(matchesCamera(lens,{getSettings:()=>({deviceId:"phone"})}),false);
  assert.equal(matchesCamera(lens,{}),false);
  resetCameraInput();
  unsubscribe();
  assert.deepEqual(changes,[lens,null]);
  assert.equal(cameraConstraints(getCameraInput()).video.facingMode.ideal,"environment");
});

test("enumerating existing inputs avoids opening the camera or listing microphones",async()=>{
  const devices={enumerateDevices:async()=>[item,item,{...item,kind:"audioinput",deviceId:"mic"}]};
  assert.deepEqual(await listCameras(devices,new AbortController().signal),[lens]);
});

test("a permission probe releases every track on success and device enumeration error",async()=>{
  for(const error of [true,false]){
    let count=0;
    const stops=[];
    const devices={
      enumerateDevices:async()=>{if(!count++)return []; if(error)throw new Error("gone"); return [item];},
      getUserMedia:async request=>{assert.equal(request.audio,false);return stream(stops);},
    };
    const pending=listCameras(devices,new AbortController().signal);
    if(error)await assert.rejects(pending,/gone/);else assert.deepEqual(await pending,[lens]);
    assert.deepEqual(stops,[1,2]);
  }
});

test("a late permission grant cannot keep camera tracks alive after cancellation",async()=>{
  const stops=[];
  const controller=new AbortController();
  const devices={enumerateDevices:async()=>[],getUserMedia:async()=>{controller.abort();return stream(stops);}};
  assert.deepEqual(await listCameras(devices,controller.signal),[]);
  assert.deepEqual(stops,[1,2]);
});

test("cancel immediately releases a permission probe while the device list is pending",async()=>{
  const stops=[];
  const controller=new AbortController();
  const result=Promise.withResolvers();
  let count=0;
  const devices={enumerateDevices:async()=>count++ ? result.promise : [], getUserMedia:async()=>stream(stops)};
  const pending=listCameras(devices,controller.signal);
  await new Promise(resolve=>setImmediate(resolve));
  controller.abort();
  assert.deepEqual(stops,[1,2]);
  result.resolve([item]);
  assert.deepEqual(await pending,[]);
  assert.deepEqual(stops,[1,2]);
});
