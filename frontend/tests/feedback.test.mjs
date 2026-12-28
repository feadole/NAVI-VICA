import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const js=ts.transpileModule(readFileSync(new URL("../lib/speech.ts",import.meta.url),"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
function engine(storage=new Map()){
  const calls=[], events=[];
  const bindings={
    "expo-speech":{speak:(text,args)=>{calls.push(text);args.onDone();},stop:()=>Promise.resolve()},
    "react-native":{Platform:{OS:"web"}},react:{},
    "./store":{getState:()=>({profile:{}})},
    "./languages":{language:()=>({tts:"en-US"})},
  };
  const speech={};
  runInNewContext(js,{exports:speech,require:id=>bindings[id],speechSynthesis:{},setTimeout,clearTimeout,
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
  speech.onSpeech(event=>events.push(event));
  return {speech,calls,events};
}
test("quiet sessions keep visible responses but silence controls and automatic alerts",()=>{
  const {speech,calls,events}=engine();
  speech.setSpokenFeedback(false);
  let presses=0,done=0,errors=0;
  speech.activateControl("Help",()=>presses++);
  speech.speak("Check in now.",{force:true,onDone:()=>done++,onError:()=>errors++});
  assert.equal(presses,1);
  assert.equal(done,1);
  assert.equal(errors,0);
  assert.deepEqual(calls,[]);
  assert.equal(events[0].text,"Check in now.");
  assert.equal(events[0].playing,false);
  assert.equal(speech.isSpeaking(),false);
});
test("an explicit playback request never unmutes future speech",()=>{
  const storage=new Map();
  engine(storage).speech.setSpokenFeedback(false);
  const {speech,calls}=engine(storage);
  assert.equal(speech.spokenFeedback(),false);
  speech.speak("Please write your answer.",{intentional:true,force:true,private:true});
  speech.speak("A later message.",{force:true});
  assert.deepEqual(calls,["Please write your answer."]);
  speech.setSpokenFeedback(true);
  assert.equal(engine(storage).speech.spokenFeedback(),true);
});
test("speech choice still works if browser storage is unavailable",()=>{
  const blocked=()=>{throw new Error("storage blocked")};
  const {speech,calls}=engine({get:blocked,set:blocked});
  speech.setSpokenFeedback(false);
  speech.speak("This should only appear in text.");
  assert.deepEqual(calls,[]);
});
