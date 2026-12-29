import test from "node:test";
import assert from "node:assert/strict";
import { initialAccess,accessCommand } from "../lib/accessCommands.ts";
import { checkMessage,messageWarnings } from "../lib/safety.ts";

const options={available:true,enrolled:false,native:false,google:false};
function step(word, state=initialAccess, overrides={}) {
  return accessCommand(state,word,{...options,...overrides});
}
test("greetings, ordinary help and signed-out commands get a usable prompt",()=>{
  for (const word of ["Hey","hello there!", "Hi VICA", "hey, hello there", "I need help.", "Are you there?", "Open chat"])
    assert.match(step(word).reply,/sign (me )?in/);
  assert.match(step("Use Google").reply,/isn’t connected/);
  assert.equal(step("Sign in with Google",initialAccess,{google:true}).action,"google");
  assert.equal(step("Hey Vai-ka, use Google Maps",initialAccess,{google:true}).action,undefined);
  assert.match(step("Hey Vee-ka").reply,/Hi, I’m VICA/);
  assert.match(step("I can't breathe").reply,/emergency services/);
});
test("enrollment verifies identity only after confirming the name",()=>{
  const ask=step("Hey Vica, create my account");
  assert.equal(ask.next.method,"device");
  assert.equal(ask.next.step,"name");
  const check=step("call me Adole Faith",ask.next);
  assert.equal(check.next.name,"Adole Faith");
  assert.equal(step("no",check.next).next.step,"name");
  assert.equal(step("confirm",check.next).action,"verify");
  assert.equal(step("log me in",initialAccess,{enrolled:true}).action,"verify");
  assert.equal(step("log me in").next.step,"address");
});
test("email fallback confirms email, offers corrections and stops before passwords",()=>{
  const ask=step("sign me up",initialAccess,{available:false});
  const address=step("yes",step("Ada",ask.next).next).next;
  assert.equal(address.step,"address");
  let check=step("my email is ada dot test at example dot org.",address);
  assert.equal(check.next.email,"ada.test@example.org");
  assert.equal(step("no",check.next).next.email,"");
  assert.equal(step("yes",check.next).action,"private");
  assert.equal(step("stop listening",check.next).action,"stop");
  assert.deepEqual(step("cancel",check.next).next,initialAccess);
  for (const state of [initialAccess,ask.next,address,check.next]) {
    const reject=step("My password is secret123",state);
    assert.equal(reject.action,"stop");
    assert.ok(!JSON.stringify(reject).includes("secret123"));
  }
});
test("message review never reads back an untrusted request or declares it safe",()=>{
  const message="URGENT. https://unknown.example. Send money now. verification code 123456";
  assert.equal(messageWarnings(message).length,4);
  assert.doesNotMatch(checkMessage(message),/123456|unknown\.example/);
  assert.match(checkMessage("How was your day?"),/could still be a scam/);
  assert.match(checkMessage(" "),/Paste a message/);
});

test("sign-in explains silent communication without requesting credentials or recording a disability as a name",()=>{
  for (const word of ["I am deaf","I can’t hear","live captions","show a message","hard of hearing"]) {
    const turn=step(word,step("Create my account").next);
    assert.equal(turn.next.name,"");
    assert.equal(turn.next.step,"name");
    assert.match(turn.reply,/type here without a microphone/);
    assert.equal(turn.action,undefined);
  }
});
