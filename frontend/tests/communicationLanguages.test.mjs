import test from "node:test";
import assert from "node:assert/strict";
import {communicationLanguages,localeTag,searchKey} from "../lib/communicationLanguages.ts";

test("caption locale selection preserves regional speech, scripts and exact locales",()=>{
  assert.equal(localeTag("en_GB"),"en-GB");
  assert.equal(localeTag("yo"),"yo-NG");
  assert.equal(localeTag("zh-Hant-TW"),"zh-Hant-TW");
  for (const bad of ["","../../","@@","und","english","fr-FR/../../","fr-FR-x-xyz"])assert.equal(localeTag(bad),undefined);
});
test("language search includes installed locales without duplicate choices",()=>{
  const choices=communicationLanguages(["en-GB","en-GB","pt-PT","zh-Hant-TW","xyz-invalid"]);
  assert.equal(choices.filter(o=>o.tag==="en-GB").length,1);
  assert.ok(choices.find(o=>o.tag==="pt-PT").search.includes("portuguese"));
  assert.ok(choices.find(o=>o.tag==="ru-RU").search.includes(searchKey("Русский")));
  assert.ok(choices.find(o=>o.tag==="yo-NG").search.includes("yoruba"));
  assert.equal(choices.some(o=>o.tag==="xyz-invalid"),false);
});
