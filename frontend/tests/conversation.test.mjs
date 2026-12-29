import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as commands from "../lib/voiceCommands.ts";
import * as camera from "../lib/cameraVoice.ts";
import * as services from "../lib/serviceRequests.ts";
import * as directions from "../lib/directions.ts";
import * as companion from "../lib/companion.ts";
import * as distance from "../lib/distance.ts";
import * as guidance from "../lib/guidance.ts";
import * as care from "../lib/care.ts";
import * as recognizer from "../lib/recognizer.web.ts";

// Use the real conversation, recognizer, and command dispatchers with
// controlled platform events, no hardware, and no network or disk writes.
const factories = {};
function load(name, modules) {
  if (!factories[name]) {
    const source = readFileSync(new URL("../lib/" + name + ".ts", import.meta.url), "utf8");
    const js = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    factories[name] = new Function("exports", "require", js);
  }
  const result = {};
  factories[name](result, id => {
    assert.ok(modules[id], "Missing test module " + id);
    return modules[id];
  });
  return result;
}

function fixture(t) {
  t.mock.timers.enable({ apis:["Date", "setTimeout"], now: new Date("2030-01-02T12:00:00Z") });
  let engine, speechListener, background;
  const prior = globalThis.webkitSpeechRecognition;
  class BrowserSpeech extends EventTarget {
    start() { engine = this; this.emit("start"); }
    abort() { if (engine === this) engine = undefined; this.emit("end"); }
    emit(name, props) {
      if (name === "end" && engine === this) engine = undefined;
      this.dispatchEvent(Object.assign(new Event(name), props));
    }
    result(...parts) {
      this.emit("result", { results: parts.map(([transcript, isFinal]) => Object.assign([{transcript}], {isFinal})) });
    }
  }
  globalThis.webkitSpeechRecognition = BrowserSpeech;
  t.after(() => {
    if (prior === undefined) delete globalThis.webkitSpeechRecognition;
    else globalThis.webkitSpeechRecognition = prior;
    directions.resetDirections();
    services.resetServiceRequests();
    camera.resetCameraCommands();
  });
  const routes = [], spoken = [], scans = [], cloud = [];
  const state = {profile:{language:"en"}, medicines:[], contacts:[]};
  const navigate = target => routes.push(target);
  const modules = {
    react: { useSyncExternalStore: (_, snapshot) => snapshot() },
    "react-native": { Platform: {OS:"web"}, AppState: {
      currentState:"active", addEventListener(_, cb) { background = cb; return {remove(){}}; },
    }},
    "expo-router": {router:{navigate, dismissTo:navigate, canGoBack:()=>false}},
    "./store": {
      getState:()=>state, captureProfile:()=>()=>true,
      setState:patch=>Object.assign(state, typeof patch === "function" ? patch(state) : patch),
    },
    "./speech": {
      setSpokenFeedback:value=>{state.feedback=value;},
      announceButtons:()=>true, speechLanguage:()=>"en-US", lastSpoken:()=>spoken.at(-1), isSpeaking:()=>false,
      onSpeech(cb) { speechListener = cb; return ()=>{ speechListener = undefined; }; },
      speak(text, options = {}) {
        spoken.push(text);
        speechListener?.({text, playing:true, ...options});
        speechListener?.({text:"", playing:false, ...options});
      },
      clearSpeech(){}, stop(){},
    },
    "./api": { askVica:async request=>{cloud.push(request); return null;} },
    "./haptics": { canVibrate:()=>true, cue:()=>true },
    "./reading": {
      queueScan:()=>scans.push("scan"), queueReading:text=>scans.push(text), handleReaderCommand:()=>false,
      getReadingActive:()=>false, pauseReading(){}, onReaderIdle:()=>()=>{},
    },
    "./lockSession": {onLockStop:()=>()=>{}, lockSessionActive:()=>false},
    "./localChat": {clearLocalChat(){}, localReply:async()=>null},
    "../assets/voice-packs.json": {default:JSON.parse(readFileSync(new URL("../assets/voice-packs.json", import.meta.url), "utf8"))},
    "./voiceCommands":commands, "./cameraVoice":camera, "./directions":directions, "./serviceRequests":services, "./companion":companion,
    "./distance":distance, "./guidance":guidance, "./care":care, "./recognizer":recognizer,
  };
  for (const name of ["languages","recognition","careVoice","contactVoice","medicineVoice","brain","conversation"])
    modules["./" + name] = load(name, modules);
  const voice = modules["./conversation"];
  const wait = async (ms = 500) => {
    await new Promise(resolve => setImmediate(resolve));
    t.mock.timers.tick(ms);
  };
  return {
    voice, state, spoken, routes, scans, cloud, wait,
    details: modules["./careVoice"].appointmentDetails,
    listen: modules["./recognition"].listen,
    engine:()=>engine, appState: value=>background(value),
    async say(text) {
      assert.ok(engine, "Expected an active recognizer for " + text);
      engine.result([text, true]);
      await wait();
    },
  };
}

test("home greets a signed-in user once without opening the microphone or duplicating chat", async t => {
  const {voice, wait, engine, state, spoken} = fixture(t);
  state.profile.name = "Alex";
  voice.changeScreen("/home");
  const close = voice.mountConversation();
  await wait(800);
  await wait();
  assert.equal(spoken.length, 1);
  assert.match(spoken[0], /Alex.*How can I help/);
  assert.equal(engine(), undefined);
  assert.equal(voice.useConversation().thread.length, 1);
  close();
  state.profile.voiceReplies = false;
  const quiet = voice.mountConversation();
  await wait(800);
  await wait();
  assert.equal(spoken.length, 1);
  quiet();
});

test("explicit nearby commands preserve the request for location across languages", async t => {
  const {voice, state, routes, cloud} = fixture(t);
  voice.changeScreen("/chat");
  t.after(voice.mountConversation());
  for (const [language, phrase] of [["en","Find the nearest pharmacy"], ["ru","Найди ближайшую аптеку"],
    ["es","Farmacia más cercana"], ["fr","PHARMACIE LA PLUS PROCHE"], ["ja","近くの薬局"]]) {
    state.profile.language = language;
    await voice.send(phrase);
    assert.deepEqual(routes.splice(0), ["/navigate"]);
    assert.equal(directions.takeDestination(), "nearest pharmacy");
  }
  state.profile.language = "es";
  await voice.send("busca una farmacia");
  assert.equal(directions.takeDestination(), "pharmacy");
  assert.deepEqual(cloud, []);
});

test("a requested sign-in handover listens once and keeps answering after pauses", async t => {
  const {voice, wait, engine, spoken, say, routes, cloud} = fixture(t);
  voice.resumeVoiceAfterSignIn();
  const close = voice.mountConversation();
  assert.equal(engine(), undefined);
  voice.changeScreen("/home");
  await wait();
  assert.equal(voice.useConversation().phase, "listening");
  const stale = engine();
  await wait(55_000);
  await wait();
  assert.notEqual(engine(), stale);
  stale.result(["call 911", true]);
  assert.deepEqual(routes, []);
  for (const greeting of ["hey", "hello there", "Vika", "Hey NAVI-VICA", "can you hear me?"]) {
    engine().emit("error", {error:"no-speech"});
    await wait();
    await say(greeting);
    assert.match(spoken.at(-1), /I’m here|what’s on your mind|Hi there/);
    assert.equal(voice.useConversation().thread.at(-2).text, greeting);
  }
  await say("I need help.");
  assert.equal(routes.at(-1), "/sos");
  assert.match(spoken.at(-1), /Nobody has been contacted/);
  await say("Hey, could you please open chat?");
  assert.equal(routes.at(-1), "/chat");
  await say("stop listening");
  assert.equal(engine(), undefined);
  assert.deepEqual(cloud, []);
  close();
  const closeAgain = voice.mountConversation();
  await wait();
  assert.equal(engine(), undefined);
  closeAgain();
});

test("interrupted and multi-part speech only dispatch complete safe requests", async t => {
  const {voice, wait, engine, spoken, routes, cloud} = fixture(t);
  voice.changeScreen("/home");
  t.after(voice.mountConversation());
  await voice.send("start listening");
  await wait();
  engine().result(["call mother", false]);
  engine().emit("end");
  await wait();
  assert.match(spoken.at(-1), /part of that/);
  assert.deepEqual(routes, []);
  engine().result(["Hello there", false]);
  await wait(4000);
  await wait();
  assert.match(spoken.at(-1), /I’m here/);
  engine().result(["Hey", true], ["VICA, open settings.", true], ["call mother", false]);
  await wait();
  assert.deepEqual(routes, ["/settings"]);
  engine().emit("error", {error:"not-allowed"});
  await wait();
  assert.equal(voice.useConversation().enabled, false);
  assert.match(voice.useConversation().notice, /microphone.*type in Chat/);
  assert.equal(engine(), undefined);
  assert.deepEqual(cloud, []);
});

test("an observer without interim fallback never receives a partial as final", t => {
  const {engine, listen} = fixture(t);
  const replies = [];
  listen({ready(){}, partial(){}, error: reason=>replies.push(reason), final: text=>replies.push(text)});
  engine().result(["open my profile", false]);
  engine().emit("end");
  assert.deepEqual(replies, ["no-speech"]);
});

test("voice cancellation, private screens and backgrounding prevent late commands", async t => {
  const {voice, engine, wait, routes, appState} = fixture(t);
  voice.resumeVoiceAfterSignIn();
  voice.resumeVoiceAfterSignIn(false);
  voice.changeScreen("/home");
  t.after(voice.mountConversation());
  await wait();
  assert.equal(engine(), undefined);
  for (const cancel of [()=>voice.changeScreen("/account"), ()=>appState("background")]) {
    voice.changeScreen("/home");
    await voice.startVoice();
    const late = engine();
    cancel();
    late.result(["open camera", true]);
    await wait();
    assert.equal(engine(), undefined);
    assert.equal(voice.useConversation().enabled, false);
    assert.deepEqual(routes, []);
  }
});

test("typed chat operates tools, app screens, personalization and safe navigation", async t => {
  const {voice, routes, scans, state, spoken, cloud} = fixture(t);
  voice.changeScreen("/chat");
  t.after(voice.mountConversation());
  for (const [command, page] of [
    ["hello there, I need help", "/sos"], ["Detect something", "/detect"],
    ["Hey VICA, can you find the nearest pharmacy to me?", "/navigate"], ["help me read this", "/read"],
    ["read: Call Mom", "/read"], ["Hey Vica, can you take me to my settings page?", "/settings"],
    ["open NAVI B", "/navi-bi"], ["Connect my drone", "/navi-bi"], ["Live captions and messages", "/communication"],
    ["Set a check-in", "/safety"], ["My medicines", "/meds"],
    ["Show my reading history", "/pair"], ["Add a reading", {pathname:"/health",params:{add:"1"}}], ["Go home", "/home"], ["show me live captions", "/communication"],
    ["Open my care organizer", "/care"], ["open care organiser", "/care"],
    ["Open communication", "/communication"], ["open personalize", "/setup"],
    ["go to quick speak", "/communication"], ["start a check-in", "/safety"],
    ["open scam checker", "/safety"], ["I need help getting to Kings Road", "/navigate"],
  ]) {
    const length = routes.length;
    await voice.send(command);
    assert.deepEqual(routes.slice(length), [page], command);
  }
  assert.deepEqual(scans, ["scan", "Call Mom"]);
  assert.equal(directions.takeDestination(), "Kings Road");
  await voice.send("is it safe to cross?");
  assert.match(spoken.at(-1), /can’t confirm/);
  for (const command of ["my name is Faith", "turn on vibration", "announce buttons", "mute chat voice", "speak in Russian"])
    await voice.send(command);
  assert.deepEqual(state.profile, {language:"ru", name:"Faith", hapticFeedback:true, announceButtons:true, voiceReplies:false});
  assert.deepEqual(cloud, []);
});

test("care requests use local records, skip ambiguous appointments and keep details out of URLs", async t => {
  const {voice, routes, state, cloud, spoken, details} = fixture(t);
  voice.changeScreen("/chat");
  t.after(voice.mountConversation());
  await voice.send("hey, add a note: Call Ruth tomorrow");
  await voice.send("log a symptom, sore throat");
  await voice.send("add appointment for Dentist on 2030-12-01 at 2:30 p.m.");
  await voice.send("show me my health card");
  assert.deepEqual(routes, ["notes","symptoms","appointments","health"].map(section=>({pathname:"/care",params:{section}})));
  assert.equal(state.profile.care.notes[0].text, "Call Ruth tomorrow");
  assert.equal(state.profile.care.symptoms[0].text, "sore throat");
  const appointment = state.profile.care.appointments[0];
  assert.equal(appointment.title, "Dentist");
  assert.equal(appointment.date, "2030-12-01");
  assert.equal(appointment.time, "14:30");
  await voice.send("add appointment for Clinic tomorrow at 3");
  assert.match(spoken.at(-1), /haven’t saved/);
  assert.equal(state.profile.care.appointments.length, 1);
  assert.equal(details("Clinic on 2030-02-29 at 14:15"), undefined);
  assert.deepEqual(details("Visit tomorrow at 12 AM", new Date(2030,11,31)), {title:"Visit", date:"2031-01-01", time:"00:00"});
  assert.deepEqual(cloud, []);
});

test("spoken and typed check-ins use the same local timer and require a final cancellation", async t => {
  const {voice, wait, routes, state, spoken, cloud, engine, say} = fixture(t);
  voice.changeScreen("/chat");
  t.after(voice.mountConversation());
  await voice.send("Hey Vica, set a check-in timer for 120 minutes.");
  assert.equal(routes.at(-1), "/safety");
  const due = Date.now() + 120 * 60_000;
  assert.equal(state.profile.checkInAt, due);
  for (const duration of ["121 minutes", "0 minutes", "-3 minutes", "1.5 minutes", "12 seconds", "5 or 10 minutes"]) {
    await voice.send("check on me in " + duration);
    assert.match(spoken.at(-1), /hasn’t changed/);
    assert.equal(state.profile.checkInAt, due);
  }
  await voice.send("cancel check-in");
  assert.equal(state.profile.checkInAt, undefined);
  await voice.startVoice();
  const started = Date.now();
  await say("Check in on me in five minutes");
  assert.equal(state.profile.checkInAt, started + 5 * 60_000);
  engine().result(["I'm OK", false]);
  engine().emit("end");
  await wait();
  assert.equal(state.profile.checkInAt, started + 5 * 60_000);
  await say("I'm okay");
  assert.equal(state.profile.checkInAt, undefined);
  await say("Start a 1-minute check-in");
  assert.equal(state.profile.checkInAt, Date.now() - 500 + 60_000);
  await say("I’m OK");
  assert.equal(state.profile.checkInAt, undefined);
  assert.deepEqual(cloud, []);
});

test("speech output and text-only operation are distinct choices", async t => {
  const {voice, state, cloud} = fixture(t);
  voice.changeScreen("/home");
  t.after(voice.mountConversation());
  await voice.startVoice();
  await voice.send("Turn off spoken feedback");
  assert.equal(voice.useConversation().enabled,true);
  assert.equal(state.feedback,false);
  await voice.send("Use text only");
  assert.equal(voice.useConversation().enabled,false);
  assert.equal(state.feedback,false);
  await voice.send("Turn on speech");
  assert.equal(state.feedback,true);
  assert.equal(voice.useConversation().enabled,false);
  assert.equal(commands.feedbackRequest("Take a note speech off"),null);
  assert.deepEqual(cloud,[]);
});

test("both VICA pronunciations dispatch service, Maps and emergency commands with no AI fallback",async t=>{
  const {voice,routes,cloud,spoken}=fixture(t);
  voice.changeScreen("/home");
  t.after(voice.mountConversation());
  await voice.send("Hey Vaika, call me a taxi to Central Station");
  assert.equal(routes.pop(),"/services");
  assert.equal(services.takeServiceRequest().query,"Central Station");
  await voice.send("Veeeka order a pizza");
  assert.equal(routes.pop(),"/services");
  assert.equal(services.takeServiceRequest().kind,"food");
  await voice.send("Hey Vee-ka, navigate to Central Station with Google Maps");
  assert.equal(routes.pop(),"/navigate");
  await voice.send("Vaika order an ambulance");
  assert.equal(routes.pop(),"/sos");
  assert.match(spoken.at(-1),/emergency|ambulance/i);
  assert.equal(services.takeServiceRequest(),undefined);
  assert.deepEqual(cloud,[]);
});
