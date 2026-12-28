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
