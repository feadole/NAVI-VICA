import { Buffer } from "node:buffer";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import { authConfiguration, configuredProviders, readCallback } from "../lib/authCore.ts";
import { sessionStorageAdapter } from "../lib/authStorage.ts";

test("configuration accepts a public key over HTTPS and rejects a secret or an unsafe URL", () => {
  const url = "https://project.example.org";
  const publicKey = "sb_publishable_sample";
  assert.equal(authConfiguration(url, publicKey).url, url);
  assert.equal(authConfiguration(url, "sb_secret_sample"), null);
  assert.equal(authConfiguration(url, "x." + btoa('{"role":"service_role"}') + ".y"), null);
  assert.equal(authConfiguration("http://example.org", publicKey), null);
  assert.equal(authConfiguration(url + "/foo", publicKey), null);
  assert.deepEqual(configuredProviders("google, AZURE,evil.test,github,google"), ["google", "github", "azure"]);
});

test("accept only an exact callback path and a single authorization code", () => {
  for (const callback of ["navi-vica:///account", "https://review.example.org/account"]) {
    assert.deepEqual(readCallback(callback + "?code=safe&sb_flow_id=12345678", callback),
      { code: "safe", flowId: "12345678" });
    assert.equal(readCallback(callback + "s?code=invalid", callback), null);
    assert.equal(readCallback("https://unexpected.example.org/account?code=invalid", callback), null);
    assert.equal(readCallback(callback + "?code=a&code=b", callback).error, true);
    assert.equal(readCallback(callback + "?code=a#access_token=ignored", callback).error, true);
    assert.equal(readCallback(callback + "?error=denied", callback).error, true);
    assert.equal(readCallback(callback + "?code=a&sb_flow_id=bad", callback).error, true);
  }
});

test("native storage round trips large unicode sessions and cleans up interrupted writes", async () => {
  const data = new Map();
  let sequence = 0;
  let fail = false;
  const sessions = sessionStorageAdapter({
    read: async key => data.get(key) ?? null,
    write: async (key, value) => {
      assert.ok(Buffer.byteLength(value) <= 2048);
      if (fail && key.endsWith(".1")) throw new Error("Storage full");
      data.set(key, value);
    },
    remove: async key => { data.delete(key); },
  }, () => String(++sequence));
  const record = JSON.stringify({ sample: "👋".repeat(1600) });
  await sessions.setItem("test", record);
  assert.equal(await sessions.getItem("test"), record);
  const count = data.size;
  fail = true;
  await assert.rejects(sessions.setItem("test", "abc".repeat(300)));
  assert.equal(data.size, count);
  assert.equal(await sessions.getItem("test"), record);
  await sessions.removeItem("test");
  assert.equal(data.size, 0);
});

// Inject only the native storage adapter so the actual store can run in Node.
function compile(file, dependencies) {
  const source = readFileSync(new URL("../lib/" + file + ".ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const result = {};
  new Function("exports", "require", js)(result, key => dependencies[key]);
  return result;
}

function profileStore(read) {
  const data = new Map();
  const store = compile("store", {
    "@react-native-async-storage/async-storage": { default: {
      getItem: async key => read ? read(key) : data.get(key),
      setItem: async (key, value) => data.set(key, value),
    } },
  });
  return { data, store };
}

test("guest and two account records keep separate contacts and medicines across switches", async () => {
  const { data, store } = profileStore();
  const guest = "navi-vica-state-v1";
  const a = { id: "user-a", name: "A" };
  const b = { id: "user-b", name: "B" };
  data.set(guest, JSON.stringify({ profile: { name: "Guest" }, contacts: [{ id: "g" }] }));
  await store.loadState();
  assert.equal(store.getState().profile.name, "Guest");
  const beforeA = store.captureProfile();
  await store.loadState(a);
  assert.ok(!beforeA());
  assert.equal(store.getState().contacts.length, 0);
  const activeA = store.captureProfile();
  store.setState({ medicines: [{ id: "a" }] });
  await store.loadState(b);
  assert.equal(store.getState().profile.name, "B");
  assert.deepEqual(store.getState().medicines, []);
  store.setState({ contacts: [{ id: "b" }] });
  await store.loadState(a);
  assert.equal(store.getState().medicines[0].id, "a");
  assert.deepEqual(store.getState().contacts, []);
  assert.ok(!activeA());
  await store.loadState(null);
  assert.equal(store.getState().contacts[0].id, "g");
  assert.deepEqual(store.getState().medicines, []);
});

test("a slow account read cannot replace a newer profile or leak into it", async () => {
  let resume;
  const { store } = profileStore(key => key.endsWith("slow")
    ? new Promise(resolve => { resume = resolve; })
    : null);
  const stale = store.loadState({ id: "slow", name: "Old" });
  await Promise.resolve();
  await store.loadState({ id: "new", name: "New" });
  resume(JSON.stringify({ profile: { name: "Delayed" } }));
  await stale;
  assert.equal(store.getState().profile.name, "New");
});

test("voice reminder is a draft, only explicit commands reach a focused screen and stale requests are dropped", async () => {
  const { store } = profileStore();
  await store.loadState();
  const voice = compile("medicineVoice", { "./store": store });
  const events = [];
  const handler = { prefill: draft => events.push(draft), command: action => { events.push(action); return true; } };
  voice.prepareMedicine("Example", 8, 30);
  const blur = voice.registerMedicine(handler);
  assert.deepEqual(events, [{ name: "Example", hour: 8, minute: 30 }]);
  assert.ok(!voice.handleMedicineCommand("Do not save reminder"));
  assert.ok(!voice.handleMedicineCommand("I took my pill"));
  assert.ok(voice.handleMedicineCommand("Save reminder."));
  assert.ok(voice.handleMedicineCommand("Cancel reminder"));
  blur();
  assert.ok(!voice.handleMedicineCommand("Save reminder."));
  voice.prepareMedicine("Old", 12, 0);
  await store.loadState({ id: "new", name: "New" });
  voice.registerMedicine(handler);
  assert.deepEqual(events.slice(1), ["save", "cancel"]);
  assert.deepEqual(store.getState().medicines, []);
});

test("every app screen other than sign-in is inside the authenticated navigation group", () => {
  const app = new URL("../app/", import.meta.url);
  const screens = readdirSync(app).filter(file => file.endsWith(".tsx") &&
    !["index.tsx", "_layout.tsx", "+html.tsx"].includes(file)).map(file => file.slice(0, -4));
  const layout = readFileSync(new URL("_layout.tsx", app), "utf8");
  const protectedSection = layout.match(/<Stack\.Protected guard=\{booted\}>([\s\S]*?)<\/Stack\.Protected>/);
  assert.ok(protectedSection);
  const registered = [...protectedSection[1].matchAll(/<Stack\.Screen name="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(registered.sort(), screens.sort());
  assert.match(layout, /<Stack\.Protected guard=\{!booted\}>\s*<Stack\.Screen name="index" \/>\s*<\/Stack\.Protected>/);
});

test("profile vault seals writes, locks stale tasks and refuses to overwrite a damaged record", async () => {
  const { data, store } = profileStore();
  const records = new Map();
  const vault = {
    async seal(json) {
      const token = "sealed-" + records.size;
      records.set(token, json);
      return token;
    },
    async open(token) {
      if (!records.has(token)) throw new Error("Unreadable");
      return records.get(token);
    },
  };
  const user = { id:"device:abc", name:"Private", vault };
  await store.loadState(user);
  const active = store.captureProfile();
  store.setState({contacts:[{id:"private-contact"}]});
  store.setState({medicines:[{id:"private-dose"}]});
  assert.equal(await store.flushProfile(), true);
  const [key] = data.keys();
  assert.equal(data.get(key), "sealed-1");
  store.lockProfile();
  assert.equal(active(), false);
  assert.equal(store.getState().profile.name, "");
  assert.deepEqual(store.getState().contacts, []);
  store.setState({contacts:[{id:"stale-contact"}]});
  await store.loadState(user);
  assert.equal(active(), false);
  assert.equal(store.getState().contacts[0].id, "private-contact");
  assert.equal(store.getState().medicines[0].id, "private-dose");
  store.lockProfile();
  data.set(key, "damaged");
  await assert.rejects(store.loadState(user), /open the saved profile/);
  assert.equal(store.captureProfile()(), false);
  store.setState({contacts:[]});
  await store.flushProfile();
  assert.equal(data.get(key), "damaged");
});

test("a failed profile save is visible until a successful retry", async () => {
  const { store } = profileStore();
  let full = true;
  await store.loadState({ id:"device:test", name:"Sample", vault:{
    async seal() { if (full) throw Error("Full"); return "sealed"; },
  } });
  store.setState({contacts:[{id:"unsaved"}]});
  assert.equal(await store.flushProfile(), false);
  assert.equal(store.getSaveWarning(), true);
  assert.equal(store.getState().contacts[0].id, "unsaved");
  full = false;
  store.setState({});
  assert.equal(await store.flushProfile(), true);
  assert.equal(store.getSaveWarning(), false);
});
