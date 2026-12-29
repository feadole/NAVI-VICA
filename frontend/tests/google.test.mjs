import { test } from "node:test";
import assert from "node:assert/strict";
import { SignJWT,generateKeyPair } from "jose";
import { googleProfile } from "../lib/verifiedGoogle.ts";
import { googleWebClient } from "../lib/authCore.ts";

const client="1234567-reviewexample.apps.googleusercontent.com";

test("direct Google sign-in accepts a web client ID, never a secret, email, or arbitrary host",()=>{
  assert.equal(googleWebClient(" "+client),client);
  for(const s of ["","GOCSPX-testkey","a@example.org",client+".test","https://"+client])assert.equal(googleWebClient(s),"");
});

test("Google profiles require a fresh, audience-bound, verified identity and single-request nonce",async()=>{
  const keys=await generateKeyPair("RS256");
  const now=Math.floor(Date.now()/1000);
  const claims={email:"alex@example.org",email_verified:true,sub:"test-id",given_name:"Alex",nonce:"test-nonce",
    iss:"https://accounts.google.com",aud:client,iat:now,exp:now+120};
  const token=patch=>new SignJWT({...claims,...patch}).setProtectedHeader({alg:"RS256"}).sign(keys.privateKey);
  const verify=async patch=>googleProfile(await token(patch),client,claims.nonce,async()=>keys.publicKey);
  assert.deepEqual(await verify({}),{email:claims.email,id:"google-web:test-id",name:"Alex"});
  for(const bad of [{aud:"elsewhere"},{nonce:"other-turn"},{email_verified:false},{iss:"https://example.com"},
    {exp:now-120},{iat:now-7200},{azp:"different-client"},{sub:""},{exp:undefined},{email_verified:"yes"}]){
    await assert.rejects(verify(bad));
  }
});
