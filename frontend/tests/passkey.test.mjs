import { Buffer } from "node:buffer";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
function compile(name, dependencies, globals = {}) {
  const source = readFileSync(new URL("../lib/" + name + ".ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {compilerOptions:{
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const exports = {};
  new Function("exports","require",...Object.keys(globals),code)(
    exports,id=>dependencies[id] ?? require(id),...Object.values(globals));
  return exports;
}

// Device account encryption is covered separately. Exercise the boundary
// here to ensure no profile is opened without successful OS verification.
function profiles() {
  const calls = [];
  const records = new Map();
  async function deviceAuth(mode, id, secret, name) {
    calls.push(mode);
    if (mode === "signUp") records.set(id,{ name, secret });
    const row = records.get(id);
    assert.ok(row);
    assert.equal(row.secret,secret);
    return {id,email:id,name:row.name};
  }
  return {calls,core:compile("passkeyCore",{"./deviceAccount":{deviceAuth}})};
}

function platform(os) {
  const records = new Map();
  const events = [];
  const {calls,core} = profiles();
  const secure = {
    isAvailableAsync:async()=>true,
    canUseBiometricAuthentication:()=>true,
    async getItemAsync(key,options) {
      if (options.requireAuthentication) {
        events.push("read");
        if (secure.cancel) throw new Error("cancelled");
      }
      return records.get(key) ?? null;
    },
    async setItemAsync(key,value,options) {
      if (options.requireAuthentication) {
        events.push("write");
        if (os === "android" && secure.cancel) throw new Error("cancelled");
      }
      records.set(key,value);
    },
    async deleteItemAsync(key) { records.delete(key); },
  };
  const api = compile("passkey",{
    "./passkeyCore":core, "expo-constants":{default:{},ExecutionEnvironment:{ StoreClient:"storeClient" }},
    "expo-crypto":{getRandomValues:array=>crypto.getRandomValues(array)},
    "expo-secure-store":secure,"react-native":{Platform:{OS:os}},
  });
  return {api,calls,events,records,secure};
}

for (const os of ["ios","android"]) {
  test(os + " biometric enrollment and later unlock both require system verification", async ()=>{
    const {api,calls,events,records,secure} = platform(os);
    assert.equal(await api.passkeyEnrolled(),false);
    await assert.rejects(api.authenticatePasskey("signIn"),{code:"missing"});
    secure.cancel = true;
    await assert.rejects(api.authenticatePasskey("signUp","Ada"));
    assert.deepEqual(calls,[]);
    assert.equal(records.size,0);
    secure.cancel = false;
    events.length=0;
    const profile = await api.authenticatePasskey("signUp","Ada");
    assert.equal(profile.name,"Ada");
    assert.equal(profile.email,"");
    assert.deepEqual(events,os==="ios" ? ["write","read"] : ["write"]);
    assert.equal(await api.passkeyEnrolled(),true);
    await assert.rejects(api.authenticatePasskey("signUp","B"),{code:"exists"});
    secure.cancel=true;
    await assert.rejects(api.authenticatePasskey("signIn"));
    assert.deepEqual(calls,["signUp"]);
    secure.cancel=false;
    assert.equal((await api.authenticatePasskey("signIn")).id,profile.id);
    assert.deepEqual(calls,["signUp","signIn"]);
    secure.canUseBiometricAuthentication=()=>false;
    assert.equal(await api.passkeyAvailable(),false);
    await assert.rejects(api.authenticatePasskey("signIn"),{code:"unavailable"});
  });
}

function browser() {
  const {calls,core}=profiles();
  const origin="https://app.example.org", hostname="app.example.org";
  const {privateKey,publicKey}=generateKeyPairSync("ec",{namedCurve:"prime256v1"});
  const bytes = value=>Uint8Array.from(value).buffer;
  const digest = value=>createHash("sha256").update(value).digest();
  const rawId = bytes(randomBytes(32)), secret = randomBytes(32);
  const localStorage = {getItem: key=>localStorage[key]??null,setItem:(key,value)=>{localStorage[key]=value;}};
  const challenges = new Set();
  const state = {};
  class PublicKeyCredential {
    static isUserVerifyingPlatformAuthenticatorAvailable = async()=>true;
    static getClientCapabilities = async()=>({"extension:prf":true});
    constructor(req,create) {
      assert.equal(create ? req.authenticatorSelection.userVerification : req.userVerification,"required");
      const challenge=Buffer.from(req.challenge).toString("base64url");
      assert.ok(!challenges.has(challenge));
      challenges.add(challenge);
      const data = Buffer.from(JSON.stringify({type:create?"webauthn.create":"webauthn.get",
        challenge:state.stale?"old":challenge,origin:state.origin||origin}));
      const auth = Buffer.concat([digest(hostname),Buffer.from([state.noVerification?1:5,0,0,0,1])]);
      if (create) state.user=req.user.id;
      this.type="public-key";
      this.rawId=rawId;
      this.response={
        clientDataJSON:bytes(data), userHandle:state.user.buffer,
        authenticatorData:bytes(auth),getAuthenticatorData:()=>bytes(auth),
        getPublicKey:()=>bytes(publicKey.export({type:"spki",format:"der"})),
        getPublicKeyAlgorithm:()=>-7,
        signature:bytes(sign("sha256",Buffer.concat([auth,digest(data)]),privateKey)),
      };
      this.getClientExtensionResults=()=>({
        prf:state.unavailable?{}:{enabled:true,results:create&&state.onGetOnly ? undefined : {first:bytes(secret)}},
      });
    }
  }
  const credentials={
    create:async({publicKey})=>new PublicKeyCredential(publicKey,true),
    get:async({publicKey})=>new PublicKeyCredential(publicKey,false),
  };
  const window={isSecureContext:true,indexedDB:{},localStorage};
  window.top=window;
  const api=compile("passkey.web",{"./passkeyCore":core},{
    location:{origin,hostname},navigator:{credentials},localStorage,window,PublicKeyCredential,
    AuthenticatorAttestationResponse:{prototype:{getPublicKey(){},getPublicKeyAlgorithm(){},getAuthenticatorData(){}}},
  });
  return {api,calls,state,localStorage,challenges};
}

test("discoverable passkeys use fresh challenges, user verification and the credential PRF",async()=>{
  const {api,calls,state,localStorage,challenges}=browser();
  assert.equal(await api.passkeyAvailable(),true);
  assert.equal(await api.passkeyEnrolled(),false);
  await assert.rejects(api.authenticatePasskey("signIn"),{code:"missing"});
  state.onGetOnly=true;
  const profile=await api.authenticatePasskey("signUp","Ada");
  assert.equal(profile.email,"");
  assert.equal(await api.passkeyEnrolled(),true);
  assert.ok(!JSON.stringify(localStorage).includes("Ada"));
  assert.equal((await api.authenticatePasskey("signIn")).id,profile.id);
  assert.equal(challenges.size,3);
  assert.deepEqual(calls,["signUp","signIn"]);
  for (const [field,value] of [["noVerification",true],["stale",true],["origin","https://elsewhere.example.org"]]) {
    state[field]=value;
    await assert.rejects(api.authenticatePasskey("signIn"),{code:"verification"});
    delete state[field];
  }
  state.unavailable=true;
  await assert.rejects(api.authenticatePasskey("signIn"),{code:"unavailable"});
  assert.deepEqual(calls,["signUp","signIn"]);
});

test("no profile or retained marker when a provider lacks encrypted passkey support",async()=>{
  const {api,calls,state}=browser();
  state.unavailable=true;
  await assert.rejects(api.authenticatePasskey("signUp","Ada"),{code:"unavailable"});
  assert.equal(await api.passkeyEnrolled(),false);
  assert.deepEqual(calls,[]);
});
