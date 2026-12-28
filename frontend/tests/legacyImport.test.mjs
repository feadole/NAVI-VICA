import { pbkdf2Sync, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import * as care from "../lib/care.ts";
import { createDeviceAuth } from "../lib/deviceAccountCore.ts";

const require = createRequire(import.meta.url);
function compile(name, dependencies, storage) {
  const source = readFileSync(new URL("../lib/" + name + ".ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {compilerOptions:{
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const exports = {};
  new Function("exports","require","localStorage",code)(
    exports,id=>dependencies[id] ?? require(id),storage);
  return exports;
}

const email = "test@example.test";
const password = "test-password";
const salt = randomBytes(16).toString("base64");
const hash = pw => pbkdf2Sync(pw,salt,150000,32,"sha256").toString("base64");
const row = {
  id:"u123", name:"Ada", email, salt, pwHash:hash(password),
  emergency:{name:"Pat", phone:"+44 123 456 7890"}, details:{meds:"Prescription"},
};
function browser(accounts=[row]) {
  const storage = new Map([["nv.accounts.v2",JSON.stringify(accounts)]]);
  const localStorage = {
    getItem:key=>storage.get(key)??null,
    setItem:(key,value)=>storage.set(key,value),
    removeItem:key=>storage.delete(key),
  };
  const records = new Map();
  const registry = {
    read:async key=>records.get(key)??null,
    async add(key,value) {
      if (records.has(key)) return false;
      records.set(key,value);
      return true;
    },
  };
  const deps = {"./deviceAccountCore":{createDeviceAuth},"./care":care};
  const {encryption} = compile("deviceAccount.web",deps,localStorage);
  const adapter = {
    registry, encryption,
    async publishImport(key,value,source) {
      if (records.has(key) || records.has(source)) throw new DOMException("Duplicate","ConstraintError");
      records.set(key,value);
      records.set(source,key);
    },
  };
  const api = compile("legacyImport.web",{...deps,"./deviceAccount.web":adapter},localStorage);
  return {api,storage,records,adapter,deviceAuth:createDeviceAuth(registry,encryption)};
}

test("only unambiguous local password accounts can be imported",async()=>{
  for (const accounts of [[],[{...row,cloud:true}],[{...row,voiceOnly:true}],[{...row,pwHash:""}]]) {
    const {api} = browser(accounts);
    assert.equal(api.legacyAvailable(),false);
    await assert.rejects(api.importPrevious(email,password),{code:"credentials"});
  }
  const {api,storage,records} = browser();
  assert.equal(api.legacyAvailable(),true);
  await assert.rejects(api.importPrevious(email,"oops"),{code:"credentials"});
  await assert.rejects(api.importPrevious("Ada",password),{code:"credentials"});
  storage.set("nv.accounts.v2",JSON.stringify([row,{...row,id:"u222"}]));
  await assert.rejects(api.importPrevious(email,password),{code:"credentials"});
  storage.set("nv.accounts.v2","not valid JSON");
  assert.equal(api.legacyAvailable(),false);
  assert.equal(records.size,0);
});

test("verified import encrypts only the selected account's state and leaves legacy records intact",async()=>{
  const {api,storage,records,deviceAuth} = browser([row,{...row,id:"u456",email:"other@example.test"}]);
  const t = 1717100000000;
  storage.set("nv.u123.nv.notes",JSON.stringify([{t:t-1000,text:"Earlier"},{t,text:"Private note"}]));
  storage.set("nv.u456.nv.notes",JSON.stringify([{t,text:"Other profile"}]));
  storage.set("nv.u123.nv.sym",JSON.stringify([{t,what:"Headache"}]));
  storage.set("nv.u123.nv.mc",JSON.stringify({blood:"O+"}));
  storage.set("nv.u123.nv.appts",JSON.stringify([
    {label:"Future",when:"2027-05-04T09:30"},{label:"Dentist",when:"2027-01-03T08:30"},
    {label:"Invalid date",when:"2027-02-31T14:00"},
  ]));
  storage.set("nv.u123.nv.alarms",JSON.stringify([{label:"Prescription",time:"13:30",taken:true}]));
  storage.set("nv.u123.nv.lang","ru");
  storage.set("nv.u123.nv.haptic","0");
  const old = new Map(storage);
  const imported = await api.importPrevious(" TEST@example.test ",password);
  const sealed = storage.get("navi-vica-state-v1.account."+encodeURIComponent(imported.id));
  for (const [key,value] of old) assert.equal(storage.get(key),value);
  for (const value of [sealed,...records.values()]) assert.doesNotMatch(value,/Private|Ada|@|test-password|Dentist/);
  const login = await deviceAuth("signIn",email,password);
  assert.equal(imported.id,login.id);
  const state = JSON.parse(await login.vault.open(sealed));
  assert.deepEqual(state.profile.care.notes,[
    {id:"notes-1",text:"Private note",createdAt:t},{id:"notes-0",text:"Earlier",createdAt:t-1000},
  ]);
  assert.equal(state.profile.care.symptoms[0].text,"Headache");
  assert.equal(state.profile.care.health.bloodGroup,"O+");
  assert.equal(state.profile.care.health.medications,"Prescription");
  assert.equal(state.profile.care.appointments[0].time,"08:30");
  assert.equal(state.profile.care.appointments.length,2);
  assert.equal(state.contacts[0].name,"Pat");
  assert.equal(state.profile.language,"ru");
  assert.equal(state.profile.hapticFeedback,false);
  assert.deepEqual(state.profile.permissions,{});
  assert.deepEqual(state.medicines,[{id:"medicine-0",name:"Prescription",hour:13,minute:30}]);
  await assert.rejects(api.importPrevious(email,password),{code:"previous"});
  assert.equal(storage.size,old.size+1);
});

test("phone-only accounts require the full number and upgrade short passwords",async()=>{
  const {api,deviceAuth} = browser([{...row,email:"",phone:"+441234567890",pwHash:hash("short1")}]);
  await assert.rejects(api.importPrevious("234567890","short1",password),{code:"credentials"});
  await assert.rejects(api.importPrevious("+441234567890","short1"),{code:"password"});
  const imported = await api.importPrevious("+44 123 456 7890","short1",password);
  assert.equal(imported.email,"+441234567890");
  const address = api.loginAddress("441234567890");
  const reopened = await deviceAuth("signIn",address,password);
  assert.equal(reopened.id,imported.id);
  await assert.rejects(deviceAuth("signIn",address,"short1"),{code:"invalid_credentials"});
});

test("a conflicting account, invalid data or failed transaction leaves no partial import",async()=>{
  const {api,storage,records,deviceAuth,adapter} = browser();
  storage.set("nv.u123.nv.notes","[broken");
  await assert.rejects(api.importPrevious(email,password),{code:"data"});
  storage.delete("nv.u123.nv.notes");
  adapter.publishImport = async()=>{ throw new DOMException("Failed","QuotaExceededError"); };
  await assert.rejects(api.importPrevious(email,password),{code:"storage"});
  assert.equal(records.size,0);
  assert.equal(storage.size,1);
  const existing = await deviceAuth("signUp",email,"different-password","Grace");
  await assert.rejects(api.importPrevious(email,password),{code:"user_already_exists"});
  const reopened = await deviceAuth("signIn",email,"different-password");
  assert.equal(existing.id,reopened.id);
  assert.equal(records.size,1);
  assert.equal(storage.size,1);
});
