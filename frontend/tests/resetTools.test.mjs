import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as camera from "../lib/cameraVoice.ts";
import * as companion from "../lib/companion.ts";
import * as services from "../lib/serviceRequests.ts";
import * as directions from "../lib/directions.ts";
import * as distance from "../lib/distance.ts";
import * as guidance from "../lib/guidance.ts";
import * as reader from "../lib/reading.ts";

// Use the real tool modules with mock native dependencies and a controllable
// account generation. Nothing here opens the device camera, contacts or dialer.
function compile(file, dependencies) {
  const source = readFileSync(new URL("../lib/" + file + ".ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const result = {};
  new Function("exports", "require", js)(result, key => dependencies[key]);
  return result;
}

const store = {
  captureProfile: () => () => true,
  getState: () => ({ contacts:[{id:"a", name:"Ada", relation:"Friend", phone:"2025550114"}] }),
};
const contacts = compile("contactVoice", { "./store":store, "expo-router":{router:{navigate(){}}} });
const medicines = compile("medicineVoice", { "./store":store });
const { resetTools } = compile("resetTools", {
  "./cameraVoice":camera, "./companion":companion, "./contactVoice":contacts,
  "./directions":directions, "./serviceRequests":services, "./distance":distance, "./guidance":guidance,
  "./medicineVoice":medicines, "./reading":reader,
});

test("profile changes discard both route requests, every reader payload, drafts and pending device actions", () => {
  for (const queue of [()=>reader.queueReading("private text"), ()=>reader.queuePhoto("data:image/jpeg;base64,/9j/2Q=="), reader.queueScan]) {
    const events = [];
    const record = value => events.push(value);
    queue();
    camera.queueCamera();
    distance.queueDistance();
    services.handleServiceRequest("Order a ride to my address","/home");
    directions.queueDestination("home address");
    directions.prepareWalk("private address","Apple Maps");
    medicines.prepareMedicine("private reminder",7,30);
    contacts.handleContactRequest("call Ada", "/chat");
    resetTools();
    assert.ok(!services.takeServiceRequest());
    resetTools();
    assert.equal(directions.takeNavigationRequest(),null);
    assert.equal(directions.takeWalkRequest(),undefined);
    reader.registerReader(record)();
    camera.registerCamera(record)();
    distance.registerDistance(record)();
    medicines.registerMedicine({prefill: record, command: record})();
    contacts.focusContacts({show: record, dial: record})();
    assert.deepEqual(events,[]);
  }
});

test("a previous controller and call confirmation cannot run after switching", () => {
  const events = [];
  const record = value => events.push(value);
  let approval;
  const old = [
    reader.registerReader(record), camera.registerCamera(record), distance.registerDistance(record),
    guidance.registerGuidance(record), companion.registerCompanion(record),
    medicines.registerMedicine({prefill: record, command: record}),
    contacts.focusContacts({show: value=>{ approval=value; }, dial: record}),
  ];
  contacts.handleContactRequest("call Ada","/sos");
  assert.ok(approval);
  reader.setReadingActive(true);
  resetTools();
  assert.equal(reader.getReadingActive(),false);
  assert.deepEqual(events,["quiet","quiet","pause"]);
  assert.equal(reader.handleReaderCommand("repeat"),false);
  assert.equal(camera.handleCameraCommand("start camera"),false);
  assert.equal(distance.handleDistanceCommand("measure distance"),false);
  assert.equal(companion.handleCompanionCommand("check in"),false);
  assert.equal(medicines.handleMedicineCommand("save reminder"),false);
  assert.equal(guidance.handleGuidanceCommand("pause guidance"),false);
  const off = contacts.focusContacts({show: record, dial: record});
  assert.match(contacts.confirmCall(approval,"a"), /expired/);
  const next = reader.registerReader(value=>events.push("next "+value));
  old.forEach(stop => stop());
  reader.queueScan();
  assert.deepEqual(events,["quiet","quiet","pause","next scan"]);
  off();
  next();
});

test("late native alarm responses cannot open reminders in a new account", () => {
  let profile = "A";
  let consumed = 0;
  let deliver;
  const notifications = {
    addNotificationResponseReceivedListener(cb) { deliver=cb; return {remove(){}}; },
    getLastNotificationResponse(){return null;},
    clearLastNotificationResponse(){consumed++;},
  };
  const alarms = compile("alarms", {
    "react-native":{Platform:{OS:"ios"}}, "expo-notifications":notifications,
    "./store":{
      captureProfile(){const current=profile;return ()=>current===profile;},
      refreshMedicines(){},
      getState(){return {medicines:[{id:"med"}]};},
    },
  });
  const result = [];
  const start = () => alarms.attachAlarmResponses(id=>result.push(id));
  const event = {notification:{date:Date.now(),request:{identifier:"test",content:{data:{medId:"med"}}}}};
  const first = start();
  profile = "B";
  deliver(event);
  first();
  const second = start();
  second();
  deliver(event);
  assert.deepEqual(result,[]);
  assert.equal(consumed,0);
  const third = start();
  deliver(event);
  assert.deepEqual(result,["med"]);
  third();
});

test("late motion events and a prior user's cooldown do not affect the new user", () => {
  let profile = "A";
  let deliver;
  const results = [];
  const motion = compile("fall", {
    "expo-sensors":{Accelerometer:{
      setUpdateInterval(){},
      addListener(callback){deliver=callback;return {remove(){}};},
    }},
    "./store":{
      captureProfile(){const current=profile;return ()=>current===profile;},
      logEvent(kind){results.push(kind);},
    },
  });
  const jolt = {x:4,y:0,z:0};
  motion.startFallDetection(()=>results.push("first"));
  const stale = deliver;
  deliver(jolt);
  profile = "B";
  stale({x:0,y:0,z:0});
  motion.stopFallDetection();
  motion.startFallDetection(()=>results.push("second"));
  stale(jolt);
  deliver(jolt);
  motion.stopFallDetection();
  assert.deepEqual(results,["fall_suspected","first","fall_suspected","second"]);
});
