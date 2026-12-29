import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as playback from "../lib/voicePlayback.ts";

const js = ts.transpileModule(readFileSync(new URL("../lib/useOpeningGreeting.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

// Exercise the actual opening effect without requesting browser audio or microphone access.
function open(t, {silent=false, hidden=false, rejected=false, skip=false}={}) {
  t.mock.timers.enable({apis:["setTimeout"]});
  const document = Object.assign(new EventTarget(), {hidden});
  let dispose, current, blocked, stopped = 0;
  const spoken = [];
  const modules = {
    "./voicePlayback":playback,
    react:{
      useEffect(effect){dispose = effect();},
      useRef(value){return {current:value};},
      useState(value){return [value, v=>{blocked=v;}];},
    },
    "react-native":{Platform:{OS:"web"},AppState:{addEventListener:()=>({remove(){}})}},
    "./speech":{
      announceButtons:()=>!silent, spokenFeedback:()=>!silent, isSpeaking:()=>!!current,
      speak(text,options){
        assert.ok(options.private);
        spoken.push(text);
        if (rejected) options.onError();
        else current=options;
      },
      stop(){stopped++;current?.onStopped();current=undefined;},
    },
  };
  const hook={};
  new Function("exports","require","document",js)(hook,id=>modules[id],document);
  const control=hook.useOpeningGreeting(skip);
  t.after(()=>dispose?.());
  return {
    control, document, spoken, blocked:()=>blocked, stopped:()=>stopped, tick:()=>t.mock.timers.tick(1000),
    finish(){current.onDone();current=undefined;},
    visibility(hidden){document.hidden=hidden;document.dispatchEvent(new Event("visibilitychange"));},
  };
}

test("the first visible sign-in screen greets once, including both account choices", t=>{
  const app=open(t,{hidden:true});
  app.tick();
  assert.deepEqual(app.spoken,[]);
  app.visibility(false);
  app.tick();
  assert.match(app.spoken[0],/Hello.*sign in or create an account/);
  app.finish();
  assert.ok(app.control.completed.current);
  app.visibility(true);
  app.visibility(false);
  app.tick();
  assert.equal(app.spoken.length,1);
});

for (const mode of ["silent","skip","pointerdown","keydown"]) {
  test("opening audio respects " + mode,t=>{
    const app=open(t,{[mode]:true});
    app.document.dispatchEvent(new Event(mode));
    app.tick();
    assert.deepEqual(app.spoken,[]);
  });
}

test("an interaction stops the greeting without restarting it",t=>{
  const app=open(t);
  app.tick();
  app.document.dispatchEvent(new Event("pointerdown"));
  app.visibility(false);
  app.tick();
  assert.equal(app.stopped(),1);
  assert.equal(app.spoken.length,1);
});

test("blocked playback offers manual replay and makes no immediate retry",t=>{
  const app=open(t,{rejected:true});
  app.tick();
  app.tick();
  assert.equal(app.blocked(),true);
  assert.equal(app.control.completed.current,false);
  assert.equal(app.spoken.length,1);
});
