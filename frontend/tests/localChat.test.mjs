import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";

function moduleFor(file, deps, fixture = source => source) {
  const source = readFileSync(new URL("../lib/" + file + ".ts", import.meta.url), "utf8");
  const js = ts.transpileModule(fixture(source), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const result = {};
  new Function("exports", "require", js)(result, key => deps[key]);
  return result;
}

function setup() {
  let owner = 1;
  let state = { profile: {} };
  const store = {
    getState: () => state,
    setState: change => { state = change(state); },
    captureProfile: () => {
      const start = owner;
      return () => owner === start;
    },
  };
  const session = moduleFor("localChatSession", { "./store": store });
  return {
    session, store, switchProfile: () => { owner++; state = { profile: {} }; },
  };
}

test("conversation requires opt-in and cannot read earlier history or another account’s exchange", async () => {
  const { session, switchProfile } = setup();
  const calls = [];
  const answer = session.createResponder(async messages => {
    calls.push(messages);
    return "Hello there.";
  });
  const history = [{ from: "me", text: "private pre-consent message" }];
  assert.equal(await answer("question", history), null);
  assert.equal(calls.length, 0);
  await session.enableWith(async () => null);
  assert.equal(await answer("first", history), "Hello there.");
  assert.equal(calls[0].length, 2);
  await answer("second", history);
  assert.deepEqual(calls[1].slice(1).map(m => m.content), ["first", "Hello there.", "second"]);
  session.clearLocalChat();
  await answer("third", history);
  assert.equal(calls[2].length, 2);
  switchProfile();
  await session.enableWith(async () => null);
  await answer("fourth", history);
  assert.equal(calls[3].length, 2);
  assert.doesNotMatch(JSON.stringify(calls), /private pre-consent/);
  session.disableOffline();
  assert.equal(await answer("ignored", history), null);
});

test("opt-out stops an in-flight completion and stale setup cannot opt in another profile", async () => {
  const { session, switchProfile, store } = setup();
  let resume;
  const pending = session.enableWith(() => new Promise(resolve => { resume = resolve; }));
  switchProfile();
  resume(null);
  await pending;
  assert.ok(!store.getState().profile.offlineChatEnabled);
  await session.enableWith(async () => null);
  let cancelled = false;
  const answer = session.createResponder(async (_messages, signal) => {
    signal.addEventListener("abort", () => { cancelled = true; });
    return new Promise(() => {});
  });
  const request = answer("hello", []);
  session.disableOffline();
  assert.equal(await request, null);
  assert.ok(cancelled);
});

test("browser checks for an installed model without triggering a download", async t => {
  const { session, store } = setup();
  const original = globalThis.LanguageModel;
  t.after(() => {
    if (original === undefined) delete globalThis.LanguageModel;
    else globalThis.LanguageModel = original;
  });
  let availability = "downloadable", count = 0, destroyed = false;
  globalThis.LanguageModel = {
    availability: async () => availability,
    create: async () => {
      count++;
      return { prompt: async text => "Answer to " + text, destroy: () => { destroyed = true; } };
    },
  };
  const web = moduleFor("localChat.web", { "./localChatSession": session });
  await web.enableOffline();
  assert.ok(!store.getState().profile.offlineChatEnabled);
  assert.equal(count, 0);
  availability = "available";
  await web.enableOffline();
  assert.equal(await web.localReply("hello", []), "Answer to hello");
  assert.ok(destroyed);
  assert.equal(count, 1);
});

test("native download rejects a short file, and cancellation leaves chat disabled", async () => {
  const { session, store } = setup();
  const entries = new Set();
  class File {
    constructor(_, path) { this.uri = path; }
    get exists() { return entries.has(this.uri); }
    get size() { return 128; }
    delete() { entries.delete(this.uri); }
  }
  let cancelled = false, slow = false, finish;
  const native = moduleFor("localChat", {
    "./localChatSession": session,
    "react-native": { Platform: { OS: "android" }, TurboModuleRegistry: { get: () => true } },
    expo: { requireOptionalNativeModule: () => ({ is64Bit: () => true }) },
    "expo-file-system": { File, Paths: { cache: "cache", availableDiskSpace: 1e9 } },
    "@noble/hashes/sha256": { sha256 },
    "@noble/hashes/utils": { bytesToHex },
    "expo-file-system/legacy": {
      FileSystemSessionType: { FOREGROUND: 1 },
      createDownloadResumable(url, uri) {
        assert.match(url, /^https:\/\/huggingface.co\/Qwen\/Qwen2.5-0.5B-Instruct-GGUF\/resolve\/[a-f0-9]{40}\//);
        return {
          downloadAsync: async () => {
            entries.add(uri);
            return slow ? new Promise(resolve => { finish = resolve; }) : { status: 200 };
          },
          cancelAsync: async () => { cancelled = true; finish(null); },
        };
      },
    },
  });
  assert.equal(entries.size, 0);
  await native.enableOffline();
  assert.ok(!store.getState().profile.offlineChatEnabled);
  assert.match(native.getOfflineStatus().note, /verify/);
  assert.equal(entries.size, 0);
  slow = true;
  const downloading = native.enableOffline();
  native.cancelDownload();
  await downloading;
  assert.ok(cancelled);
  assert.equal(entries.size, 0);
  assert.ok(!store.getState().profile.offlineChatEnabled);
});

test("native installer verifies bytes before enabling, releases the model after each turn and can delete it", async () => {
  const { session, store } = setup();
  const entries = new Set();
  const sample = new Uint8Array([1, 2, 3]);
  let good = false, released = 0, installed = 0;
  class File {
    constructor(_, path) { this.uri = path; }
    get exists() { return entries.has(this.uri); }
    get size() { return sample.length; }
    delete() { entries.delete(this.uri); }
    move(file) {
      this.delete();
      entries.add(file.uri);
      installed++;
    }
    open() {
      return {
        readBytes: () => good ? sample : new Uint8Array([3, 2, 1]),
        close() {},
      };
    }
  }
  const native = moduleFor("localChat", {
    "./localChatSession": session,
    "react-native": { Platform: { OS: "android" }, TurboModuleRegistry: { get: () => true } },
    expo: { requireOptionalNativeModule: () => ({ is64Bit: () => true }) },
    "expo-file-system": { File, Paths: { cache: "cache", availableDiskSpace: 1e9 } },
    "@noble/hashes/sha256": { sha256 },
    "@noble/hashes/utils": { bytesToHex },
    "expo-file-system/legacy": {
      FileSystemSessionType: { FOREGROUND: 1 },
      createDownloadResumable(_url, uri) {
        return { downloadAsync: async () => { entries.add(uri); return { status: 200 }; } };
      },
    },
    "llama.rn": {
      initLlama: async () => ({
        completion: async () => ({ text: "My reply" }),
        release: async () => { released++; },
      }),
    },
  }, source => source
    .replace(/const size = \d+;/, "const size = " + sample.length + ";")
    .replace(/const checksum = "[a-f0-9]+";/, 'const checksum = "' + bytesToHex(sha256(sample)) + '";'));
  await native.enableOffline();
  assert.ok(!store.getState().profile.offlineChatEnabled);
  assert.equal(installed, 0);
  assert.equal(entries.size, 0);
  good = true;
  await native.enableOffline();
  assert.ok(store.getState().profile.offlineChatEnabled);
  assert.equal(installed, 1);
  assert.equal(entries.size, 1);
  assert.equal(await native.localReply("hello", []), "My reply");
  assert.equal(released, 1);
  native.disableOffline();
  assert.equal(await native.localReply("hello", []), null);
  await native.enableOffline();
  assert.equal(installed, 1);
  native.removeOffline();
  assert.ok(!store.getState().profile.offlineChatEnabled);
  assert.equal(entries.size, 0);
});
