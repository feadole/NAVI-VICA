import test from "node:test";
import assert from "node:assert/strict";
import { countryOptions, internationalPhone, regionForLocale } from "../lib/phone.ts";
import { accessCommand, initialAccess } from "../lib/accessCommands.ts";
import { authError } from "../lib/authCore.ts";

test("the country picker preserves shared calling codes and searchable country names",()=>{
  const countries=countryOptions("es");
  assert.ok(countries.length>=240);
  assert.ok(countries.filter(c=>c.code==="+1").length>2);
  assert.ok(countries.find(c=>c.country==="GB").search.includes("united kingdom"));
  assert.equal(countries.find(c=>c.country==="NG").code,"+234");
  assert.equal(regionForLocale("en-NG"),"NG");
  assert.equal(regionForLocale("en"),undefined);
  assert.equal(regionForLocale("garbage:locale"),undefined);
});

test("local and international formats identify the same account",()=>{
  const parsed=internationalPhone("020 7946 0018","GB");
  assert.equal(parsed.number,"+442079460018");
  assert.deepEqual(internationalPhone("+44 20 7946 0018","CA"),parsed);
  assert.deepEqual(internationalPhone("٠٢٠٧٩٤٦٠٠١٨","GB"),parsed);
  assert.equal(internationalPhone("0803 123 4567","NG").number,"+2348031234567");
  assert.equal(internationalPhone("(202) 555-0123","US").number,"+12025550123");
  for(const entry of ["123","Hey +44 20 7946 0018","00 1 202 555 0123","07700900123 ext 5","+99999999999999","+44 20 7946 0018 ext 9"])
    assert.equal(internationalPhone(entry,"GB"),undefined,entry);
});

test("spoken and written phone requests open private entry and never request an OTP by voice",()=>{
  const options={available:true,enrolled:true,google:false,native:false};
  for(const [text,creating] of [["Sign up with my phone number",true],["Log me in by phone",false],["Use SMS",false],["Create an account with mobile",true]]) {
    const turn=accessCommand(initialAccess,text,options);
    assert.equal(turn.action,"phone");
    assert.equal(turn.next.creating,creating);
    assert.equal(turn.next.email,"");
  }
  assert.equal(accessCommand(initialAccess,"Google",{...options,google:true}).action,"google");
  assert.match(authError({code:"otp_expired"}),/expired/);
  assert.match(authError({code:"over_sms_send_rate_limit"}),/wait/);
});
