import assert from "node:assert/strict";
import test from "node:test";
import { askingDistance, choiceIndex, cue, guidanceSummary, startsGuidance, handleGuidanceCommand, makeTracker, range, registerGuidance } from "../lib/guidance.ts";

const now = 123450000;
const meters = 6371000 * Math.PI / 180;
const xy = (x, y) => ({ lon: x / meters, lat: y / meters });
const fix = (x, y, time = 0) => ({ ...xy(x, y), timestamp: now + time, accuracy: 5 });
const path = [xy(0, 0), xy(100, 0), xy(100, 100)];
const walk = { distance: 200, duration: 180, path, steps: [
  { point: path[0], instruction: "Head east", distance: 100 },
  { point: path[1], instruction: "Turn left onto Strand", distance: 100 },
  { point: path[2], instruction: "End of the walking route", distance: 0 },
] };

test("numbered choices accept speakable ordinals and reject incidental numbers", () => {
  for (const [s, i] of [["one", 0], ["choose one", 0], ["the second one", 1], ["pick number 3", 2],
    ["select the fourth", 3], ["option five", 4], ["take me to 112 Road", -1], ["not the first", -1]]) {
    assert.equal(choiceIndex(s), i, s);
  }
});

test("only focused voice handlers run and a stale screen cannot unregister the active one", () => {
  const seen = [];
  const close1 = registerGuidance(() => { assert.fail("stale screen"); });
  const close2 = registerGuidance(s => { seen.push(s); return s === "Start guidance"; });
  close1();
  assert.equal(handleGuidanceCommand("Hey Vica, Start guidance please!"), true);
  assert.equal(handleGuidanceCommand("help"), false);
  close2();
  assert.equal(handleGuidanceCommand("Start guidance"), false);
  assert.deepEqual(seen, ["Start guidance", "help"]);
});

test("live progress measures distance along a bend, then announces the next real turn", () => {
  const match = makeTracker(walk);
  const start = match(fix(0, 0), now);
  assert.equal(start.status, "matched");
  assert.equal(Math.round(start.progress.remaining), 200);
  assert.ok(range(path[0], path[2]) < 145);
  assert.match(cue(walk, start.progress), /Head east.*100 meters, turn left/);
  const turn = match(fix(96, 0, 64000), now + 64000);
  assert.equal(turn.progress.next, 1);
  assert.match(cue(walk, turn.progress), /Coming up, turn left/);
  const past = match(fix(100, 14, 80000), now + 80000);
  assert.equal(past.progress.next, 2);
  assert.equal(Math.round(past.progress.remaining), 86);
  const near = match(fix(100, 94, 145000), now + 145000);
  assert.equal(near.progress.nearEnd, true);
  assert.match(cue(walk, near.progress), /Near the end/);
});

test("time and poor fixes cannot simulate progress, arrival or a turn", () => {
  const match = makeTracker(walk);
  const a = match(fix(0, 0), now);
  for (const accuracy of [null, 30, -1, NaN]) {
    assert.deepEqual(match({ ...fix(100, 95), accuracy }, now), { status: "poor" });
  }
  assert.deepEqual(match(fix(100, 95, -20000), now), { status: "poor" });
  assert.deepEqual(match(fix(58, -45), now), { status: "off" });
  assert.deepEqual(match(fix(100, 90, 2000), now + 2000), { status: "uncertain" });
  const b = match(fix(0, 0, 70000), now + 70000);
  assert.equal(a.progress.remaining, b.progress.remaining);
  assert.equal(b.progress.next, 1);
});

test("reversing and jumping across the route do not continue stale forward guidance", () => {
  const match = makeTracker(walk);
  assert.equal(match(fix(85, 0), now).status, "matched");
  assert.equal(match(fix(21, 0, 40000), now + 40000).status, "uncertain");
  assert.equal(match(fix(66, 70, 60000), now + 60000).status, "off");
});

test("a shaky endpoint and a selected place far from the route do not imply arrival", () => {
  const match = makeTracker(walk);
  assert.equal(match({ ...fix(100, 97), accuracy: 18 }, now).progress.nearEnd, false);
  assert.equal(match(fix(118, 100), now).status, "off");
  assert.equal(match(fix(100, 97), now).progress.nearEnd, true);
});

test("an ambiguous intersection or close parallel path never counts as a particular turn", () => {
  const doubled = { ...walk, path: [xy(0,0), xy(100,0), xy(100,8), xy(0,8)] };
  assert.equal(makeTracker(doubled)(fix(40,4), now).status, "uncertain");
  const crossing = { ...walk, path: [xy(0,0), xy(100,100), xy(0,100), xy(100,0)] };
  assert.equal(makeTracker(crossing)(fix(50,50), now).status, "uncertain");
});

test("gradually walking back is caught even with small changes between readings", () => {
  const match = makeTracker(walk);
  for (const [x, t] of [[65,0],[61,4000],[57,8000]]) {
    assert.equal(match(fix(x,0,t), now+t).status, "matched");
  }
  assert.equal(match(fix(53,0,12000), now+12000).status, "uncertain");
});

test("spoken guidance keeps route distance separate from obstacle range and GPS precision", () => {
  const match = makeTracker(walk);
  const { progress } = match({...fix(96,0),accuracy:9}, now);
  const message = cue(walk, progress);
  assert.match(message, /can’t pinpoint/);
  const reply = guidanceSummary({ message, progress });
  assert.match(reply, /about 100 meters left.*accuracy is about 9 meters/);
  assert.doesNotMatch(reply, /4 meters|[0-9] steps|clear|safe/);
  assert.equal(guidanceSummary({message:"GPS unavailable"}), "GPS unavailable");
  for (const f of [fix(0,0,-11000), fix(0,0,3000), {...fix(0,0), accuracy:0}]) {
    assert.equal(makeTracker(walk)(f,now).status, "poor");
  }
});

test("voice can request the live walk, confirm a choice and ask for progress", () => {
  for (const text of ["Let’s go together", "Start walking", "Resume navigation", "Walk with me"]) assert.ok(startsGuidance(text));
  for (const text of ["How far", "How much further", "How far to the next turn", "How far away is my destination"]) assert.ok(askingDistance(text));
  for (const text of ["Is it safe to cross", "Stop navigation", "How far is the chair"]) {
    assert.ok(!startsGuidance(text));
    assert.ok(!askingDistance(text));
  }
  assert.equal(choiceIndex("I want the third one"),2);
  assert.equal(choiceIndex("go with option two"),1);
});
