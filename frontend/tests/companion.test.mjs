import test from "node:test";
import assert from "node:assert/strict";
import { companionAction, registerCompanion, handleCompanionCommand, setups } from "../lib/companion.ts";

test("the six NAVI-BI setups match the communication channels in Table 7",()=>{
  assert.deepEqual(setups.map(s=>[s.mode,s.audio,s.buzz]),[
    ["both",false,false],["face",true,false],["text",false,true],
    ["face",true,false],["text",true,false],["both",true,true],
  ]);
  setups.forEach((s,i)=>{
    assert.deepEqual(companionAction("use "+s.label),{setup:i});
    assert.deepEqual(companionAction("Choose "+(i+1)),{setup:i});
  });
});
test("check-ins and companion controls stay within the focused preview",()=>{
  assert.equal(handleCompanionCommand("I’m okay"),false);
  const received=[];
  const off=registerCompanion(e=>received.push(e));
  for(const s of ["Try a check-in","I’m okay","Text and hands","Vibration on","Voice off","Show the model","I need help"]) {
    assert.ok(handleCompanionCommand(s),s);
  }
  for(const s of ["Read this","Okay I need help","Call my daughter","Open navigation"]) assert.equal(handleCompanionCommand(s),false);
  off();
  assert.equal(handleCompanionCommand("choose one"),false);
  assert.deepEqual(received,["check","okay",{mode:"both"},{channel:"vibration",enabled:true},{channel:"voice",enabled:false},"model","help"]);
});
