import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const root = JSON.parse(read("vercel.json"));
const preview = JSON.parse(read("frontend/scripts/vercel.preview.json"));

test("the Git build and prebuilt review serve the same mobile and original web routes", () => {
  assert.equal(root.outputDirectory, "frontend/dist/" + preview.outputDirectory);
  assert.deepEqual(root.rewrites, preview.rewrites);
  assert.deepEqual(root.redirects, preview.redirects);
  assert.match(root.buildCommand, /frontend run preview/);
  assert.equal(root.redirects.find(item=>item.source==="/classic").destination, "/classic/index.html");
  assert.equal(root.rewrites.at(-1).destination, "/index.html");
});

test("original web app starts on sign-in without a guest or saved account picker", () => {
  const page = read("web/index.html");
  assert.match(page, /<body class="on-auth">/);
  assert.match(page, /id="signin" class="view auth active"/);
  assert.equal(page.match(/class="view[^"]* active"/g).length, 1);
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ["siGo","siListen","siToSignup","acSignout","acSwitch","stopListening"]) assert.ok(ids.includes(id));
  for (const id of ["siRemember","floatMic","floatChat","siQuick"]) assert.ok(!ids.includes(id));
  for (const name of ["siId","siPw","suName","suEmail","suPw","suPw2","fgId"]) assert.ok(page.includes('for="' + name + '"'));
});

test("the language packs expose sign-in audio, switching and an explicit mic prompt", () => {
  const nodes = {};
  const context = { document:{getElementById: id => nodes[id] ??= {}} };
  runInNewContext(read("web/i18n.js"), context);
  const codes = ["en","ru"];
  for (const lang of readdirSync(new URL("../web/lang",import.meta.url))) {
    runInNewContext(read("web/lang/" + lang),context);
    codes.push(lang.split(".")[0]);
  }
  assert.equal(codes.length,18);
  for (const code of codes) {
    context.code = code;
    runInNewContext("updateAccessLabels(code)",context);
    for (const id of ["siListenLabel","stopListening","acSwitch"]) assert.ok(nodes[id].textContent.length > 1);
    assert.ok(runInNewContext("I18N[code].t.statusIdle === accessLabels[code][3]",context));
  }
});

test("a synchronous voice list can populate the picker on first load", () => {
  const script = read("web/app.js");
  const fragment = script.slice(script.indexOf("let voices ="),script.indexOf("let speaking ="));
  const options = [];
  const voice = {lang:"en-US", name:"Ava"};
  const context = {
    speechSynthesis:{getVoices:()=>[voice]}, window:{speechSynthesis:true},
    S:{lang:"en"}, I18N:{en:{tts:"en-US"}}, LS:()=>"",
    document:{getElementById:()=>({append: option=>options.push(option)}),createElement:()=>({})},
  };
  runInNewContext(fragment,context);
  assert.equal(options[0].value,"Ava");
  assert.ok(options[0].selected);
  assert.equal(typeof context.speechSynthesis.onvoiceschanged,"function");
});
