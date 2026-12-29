import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../lib/contactVoice.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const ada = { id: "a", name: "Ada O’Brien", relation: "Daughter", phone: "+1 (202) 555-0101" };
const ann = { id: "b", name: "Ann Smith", relation: "Daughter", phone: "202-555-0102" };

function setup(contacts = [ada]) {
  const api = {}, routes = [], phones = [];
  let owner = 1, now = 0, offer = null;
  const store = {
    getState: () => ({ contacts }),
    captureProfile: () => {
      const start = owner;
      return () => owner === start;
    },
  };
  const deps = {
    "./store": store,
    "expo-router": { router: { navigate: path => routes.push(path) } },
  };
  new Function("exports", "require", "Date", code)(api, id => deps[id], { now: () => now });
  const focus = () => api.focusContacts({
    show: next => { offer = next; },
    dial: number => { phones.push(number); },
    dialEmergency: number => { phones.push("emergency:" + number); },
  });
  return {
    ...api, routes, phones, focus, offer: () => offer,
    expire: () => { now += 61000; },
    switchAccount: () => { owner++; },
    changeContacts: next => { contacts = next; },
    command: (raw, path = "/sos") => api.handleContactRequest(raw, path),
  };
}

test("a relationship or an exact name opens a review screen with no contact data in the route", () => {
  const app = setup();
  assert.match(app.command("Call my daughter.", "/chat"), /Ada.*open dialer/i);
  assert.deepEqual(app.routes, ["/sos"]);
  assert.deepEqual(app.phones, []);
  app.focus();
  assert.equal(app.offer().choices[0].name, ada.name);
  assert.match(app.command("Yes."), /say open dialer/i);
  assert.deepEqual(app.phones, []);
  assert.match(app.command("Open dialer!"), /opening/i);
  assert.deepEqual(app.phones, ["+12025550101"]);
  app.command("open dialer");
  app.command("Please call Ada O'Brien");
  app.command("cancel call");
  app.command("open dialer");
  assert.equal(app.phones.length, 1);
});

test("multiple matches require a full name or a specific on-screen selection", () => {
  const app = setup([ada, ann]);
  app.focus();
  assert.match(app.command("Call my daughter"), /more than one.*Ada.*Ann Smith/i);
  assert.equal(app.offer().choices.length, 2);
  app.command("open dialer");
  assert.deepEqual(app.phones, []);
  const stale = app.offer();
  app.command("Call Ann Smith");
  app.confirmCall(stale, ada.id);
  assert.deepEqual(app.phones, []);
  app.confirmCall(app.offer(), ann.id);
  assert.deepEqual(app.phones, ["2025550102"]);
});

test("old approvals stop working after leaving, timeout, contact changes or switching profile", () => {
  for (const change of ["blur", "expire", "switchAccount", "phone", "route", "denial"]) {
    const app = setup();
    const blur = app.focus();
    app.command("Ring Ada");
    const offer = app.offer();
    if (change === "blur") { blur(); app.focus(); }
    if (change === "phone") app.changeContacts([{ ...ada, phone: "2025550123" }]);
    if (change === "route") app.command("open dialer", "/home");
    if (change === "denial") app.command("Do not open dialer");
    if (change === "expire" || change === "switchAccount") app[change]();
    app.command("open dialer");
    app.confirmCall(offer, ada.id);
    assert.deepEqual(app.phones, []);
  }
});

test("never dial an arbitrary input, emergency service, short code or unsafe saved number", () => {
  const app = setup();
  app.focus();
  assert.equal(app.command("Read this"), undefined);
  for (const request of ["call 112", "call 911", "call an ambulance", "call +12025550101", "call the police"]) {
    assert.match(app.command(request), /emergency help/i);
    app.command("open dialer");
  }
  for (const phone of ["112", "911", "12345", "tel:2025550102", "2025550102;1", "2025550102#"]) {
    app.changeContacts([{ ...ada, phone }]);
    app.command("Call my daughter");
    app.command("open dialer");
  }
  assert.deepEqual(app.phones, []);
  app.changeContacts([]);
  assert.match(app.command("Call my daughter", "/home"), /add their name/i);
  assert.ok(app.routes.every(path => path === "/sos"));
});

test("requests for an ambulance start review without guessing a location or contacting anyone",()=>{
  for (const phrase of ["Call an ambulance", "Get me an ambulance now", "I need an ambulance",
    "I can’t breathe, call an ambulance", "Get an ambulance for my friend", "She needs an ambulance",
    "Order an ambulance for me", "Vica, request an ambulance", "Send paramedics", "Please book an ambulance",
    "Could you call for an ambulance?", "Send us an ambulance to my current location"]) {
    const app = setup();
    assert.match(app.command(phrase,"/chat"),/can’t send an ambulance/,phrase);
    assert.deepEqual(app.routes,["/sos"]);
    app.focus();
    assert.equal(app.offer().emergency.number,"");
    assert.equal(app.offer().emergency.ambulance,true);
    assert.deepEqual(app.offer().choices,[]);
    app.command("yes");
    app.command("Open dialer");
    app.command("Confirm 112");
    assert.deepEqual(app.phones,[]);
  }
});

test("the public ambulance flow only accepts a fresh explicit confirmation of the reviewed number",()=>{
  const {emergencyCommand:turn}=setup();
  let offer=turn("I need an ambulance").next;
  assert.equal(offer.number,"");
  offer=turn("I’m in Nigeria",offer).next;
  assert.equal(offer.number,"112");
  assert.equal(offer.ambulance,true);
  for (const phrase of ["yes","open dialer","confirm 911","don't confirm 112","confirm 112#","confirm 112;5","call 112"]) {
    assert.equal(turn(phrase,offer)?.dial,undefined,phrase);
  }
  assert.equal(turn("confirm one one two",offer).dial,"112");
  assert.equal(turn("confirm 112",{...offer,expires:0}).dial,undefined);
  assert.equal(turn("confirm 112")?.dial,undefined);
  const unsupported=turn("Call an ambulance in Atlantis").next;
  assert.equal(unsupported.number,"");
  assert.equal(turn("Call 123",unsupported)?.dial,undefined);
});

test("a supported number opens only the system handoff, at most once after matching confirmation",()=>{
  for (const [region,number] of [["Nigeria","112"],["USA","911"],["UK","999"],["Australia","000"],["South Africa","10177"]]) {
    const app=setup();
    app.focus();
    app.command("Call an ambulance in the "+region);
    assert.equal(app.offer().emergency.number,number);
    assert.deepEqual(app.phones,[]);
    assert.match(app.command("confirm "+number),/Complete the call/);
    app.command("confirm "+number);
    assert.deepEqual(app.phones,["emergency:"+number]);
    assert.equal(app.offer(),null);
  }
  const app=setup();
  app.focus();
  app.command("call nine one one");
  app.command("change number");
  app.command("confirm 911");
  assert.deepEqual(app.phones,[]);
  app.command("one one two");
  app.command("open dialer for 112");
  assert.deepEqual(app.phones,["emergency:112"]);
});

test("a cancelled, replaced, backgrounded or expired emergency request never authorizes a later handoff",()=>{
  for(const action of ["cancel call","no","read this","call my daughter","call 999","account","expiry","leave","no-focus"]) {
    const app=setup();
    const blur=app.focus();
    app.command("call 911");
    if(action==="account")app.switchAccount();
    else if(action==="expiry")app.expire();
    else if(action==="leave"){blur();app.focus();}
    else if(action==="no-focus")blur();
    else app.command(action);
    app.command("confirm 911");
    assert.deepEqual(app.phones,[],action);
  }
});

test("emergency and personal contact requests don’t intercept rides, addresses, readings or dictation",()=>{
  const app=setup();
  app.focus();
  for(const phrase of ["Call a cab", "Call me a ride", "Call an Uber to the library", "Call my taxi",
    "Take me to 112 North Road", "Detect an ambulance", "Order an ambulance toy", "Read: call an ambulance", "Don't call an ambulance","15","120","one hundred and twelve meters"]) {
    assert.equal(app.command(phrase),undefined,phrase);
    assert.equal(app.offer(),null,phrase);
  }
  assert.deepEqual(app.phones,[]);
  assert.deepEqual(app.routes,[]);
});

test("the emergency phone boundary only passes supported numbers to a mock phone app",async()=>{
  const source=readFileSync(new URL("../components/EmergencyDialer.tsx", import.meta.url), "utf8");
  const js=ts.transpileModule(source,{compilerOptions:{
    module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.React,
  }}).outputText;
  const attempts=[], api={};
  const deps={
    "react-native":{Linking:{openURL:url=>attempts.push(url)}, StyleSheet:{create:x=>x}},
    "../theme":{colors:{},type:{}}, "../lib/contactVoice":setup(),
  };
  new Function("exports","require",js)(api,id=>deps[id]||{});
  for (const invalid of ["123","tel:112","911*1","112;1","911#","112\n","911.0", ""]){
    await assert.rejects(api.openEmergencyPhone(invalid));
  }
  assert.deepEqual(attempts,[]);
  await api.openEmergencyPhone("112");
  assert.deepEqual(attempts,["tel:112"]);
});
