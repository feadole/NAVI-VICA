import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { createDeviceAuth } from "../lib/deviceAccountCore.ts";

const require = createRequire(import.meta.url);

// Exercise the actual platform adapters. Replace only browser disk storage
// and Expo's native keychain/randomness bridges in this Node process.
function accountFixture(records = new Map(), native = false) {
  const storage = {
    read: async key => records.get(key) ?? null,
    async add(key, value) {
      if (records.has(key)) return false;
      records.set(key, value);
      return true;
    },
  };
  const path = native ? "deviceAccount.ts" : "deviceAccount.web.ts";
  const code = ts.transpileModule(readFileSync(new URL("../lib/" + path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modules = {
    "./deviceAccountCore": { createDeviceAuth: (registry, api) => createDeviceAuth(native ? registry : storage, api) },
    "expo-crypto": { getRandomValues: data => crypto.getRandomValues(data) },
    "expo-secure-store": {
      getItemAsync: storage.read,
      setItemAsync: async (key, value) => records.set(key, value),
    },
  };
  const output = {};
  new Function("exports", "require", code)(output, id => modules[id] ?? require(id));
  return output.deviceAuth;
}

const email = "test@example.org";
const password = "test password 🌊";

test("local account creation rejects duplicate and invalid credentials and unlocks after restart", async () => {
  const records = new Map();
  const auth = accountFixture(records);
  await assert.rejects(auth("signUp", email, "1234"), { code: "weak_password" });
  await assert.rejects(auth("signIn", email, password), { code: "invalid_credentials" });
  const account = await auth("signUp", " Test@Example.org ", password, "Zoë");
  assert.match(account.id, /^device:[0-9a-f]{32}$/);
  assert.equal(account.email, email);
  const registry = JSON.stringify([...records]);
  for (const text of [email, password, "Zoë", account.id]) assert.equal(registry.includes(text), false);
  await assert.rejects(auth("signUp", email, password), { code: "user_already_exists" });
  await assert.rejects(auth("signIn", email, "wrong password"), { code: "invalid_credentials" });
  const data = '{"notes":"личное"}';
  const sealed = await account.vault.seal(data);
  assert.notEqual(await account.vault.seal(data), sealed);
  assert.ok(!sealed.includes("личное"));
  const unlocked = await accountFixture(records)("signIn", email, password);
  assert.equal(unlocked.id, account.id);
  assert.equal(unlocked.name, "Zoë");
  assert.equal(await unlocked.vault.open(sealed), data);
  const changed = sealed.slice(0,-1) + (sealed.endsWith("0") ? "1" : "0");
  await assert.rejects(unlocked.vault.open(changed));
  const other = await auth("signUp", "second@example.org", password, "Other");
  await assert.rejects(other.vault.open(sealed));
});

test("concurrent signup cannot overwrite an existing account", async () => {
  const auth = accountFixture();
  const attempts = await Promise.allSettled(["first password", "second password"].map(p => auth("signUp", email, p)));
  assert.equal(attempts.filter(result=>result.status === "fulfilled").length, 1);
  assert.equal(attempts.find(result=>result.status === "rejected").reason.code, "user_already_exists");
});

test("native adapter protects each account using the same profile format", async () => {
  const records = new Map();
  const account = await accountFixture(records,true)("signUp",email,password,"Zoë");
  assert.equal(records.size,1);
  assert.ok([...records.values()][0].length < 2048);
  const sealed = await account.vault.seal("Привет");
  const unlocked = await accountFixture(records)("signIn",email,password);
  assert.equal(await unlocked.vault.open(sealed),"Привет");
  assert.equal(await account.vault.open(await unlocked.vault.seal("Hello")),"Hello");
});

test("a failed registry write never returns an unlocked account", async () => {
  const broken = new Map();
  broken.set = () => { throw new Error("storage full"); };
  await assert.rejects(accountFixture(broken)("signUp", email, password), { code: "storage_unavailable" });
});
