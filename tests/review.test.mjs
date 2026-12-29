import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync,existsSync } from "node:fs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const root = JSON.parse(read("vercel.json"));
const preview = JSON.parse(read("frontend/scripts/vercel.preview.json"));

test("the Git build and prebuilt review serve one web app, redirecting previous bookmarks", () => {
  assert.equal(root.outputDirectory, "frontend/dist/" + preview.outputDirectory);
  assert.deepEqual(root.rewrites, preview.rewrites);
  assert.deepEqual(root.redirects, preview.redirects);
  assert.match(root.buildCommand, /frontend run preview/);
  assert.equal(root.redirects.find(item=>item.source==="/classic/:path*").destination,"/");
  assert.equal(root.rewrites.at(-1).destination,"/index.html");
  assert.ok(!existsSync(new URL("../web/index.html",import.meta.url)));
  assert.doesNotMatch(read("frontend/scripts/preview.mjs"), /cpSync\(|classic\/index.html/);
});

test("sign-in has voice and chat without exposing private tools or a second app", () => {
  const page=read("frontend/app/index.tsx");
  assert.match(page,/Talk to VICA/);
  assert.match(page,/Message VICA/);
  assert.match(page,/useAccessVoice/);
  assert.match(page,/Import previous account/);
  assert.doesNotMatch(page,/\/classic|Use the original|Continue as guest/);
  const stack=read("frontend/app/_layout.tsx").split("<Stack.Protected guard={booted}>")[1].split("</Stack.Protected>")[0];
  for(const name of ["care","communication","safety","read","navigate","detect","navi-bi","home","services"])assert.ok(stack.includes('name="'+name+'"'));
});

test("app packaging keeps old browser data available for verified import",()=>{
  const script=read("frontend/scripts/preview.mjs");
  assert.match(script,/reg\.unregister\(\)/);
  assert.doesNotMatch(script,/localStorage\.clear|indexedDB\.deleteDatabase/);
  assert.match(script,/display: "standalone"/);
});

test("the public sign-in and companion screens have no project bylines",()=>{
  for (const screen of ["index","navi-bi"]) {
    const source=read("frontend/app/"+screen+".tsx");
    assert.doesNotMatch(source,/styles\.credit|concept by|designed by|developed by|NAVI-VICA\s+\/\s+/i);
  }
  const history=read("frontend/app/pair.tsx");
  assert.match(history,/item\.source === "manual"/);
  assert.doesNotMatch(history,/72 bpm|120\/80 mmHg|Simulated reading/);
});
