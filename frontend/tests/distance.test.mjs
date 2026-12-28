import test from "node:test";
import assert from "node:assert/strict";
import { makeSurfaceTracker, distanceWords, asksForDistance, stepCommand, validStep, queueDistance, registerDistance, handleDistanceCommand } from "../lib/distance.ts";
import { confirmedObjects } from "../lib/cameraVoice.ts";
import { makeImpactCheck } from "../lib/impact.ts";
import { focusedControl } from "../lib/voiceCommands.ts";

test("three recent depth samples for one surface are required before speech", () => {
  const update = makeSurfaceTracker();
  const read = (meters, t) => update({ status:"measured", meters, timestampMs:t }, t);
  assert.equal(read(1.38, 0), undefined);
  assert.equal(read(1.4, 200), undefined);
  const surface = read(1.42, 400);
  const words = distanceWords(surface, 70, 400);
  assert.match(words, /1.4 meters.*About 2 of your step lengths/);
  assert.doesNotMatch(words, /walk|move|safe|clear|forward/);
  assert.doesNotMatch(distanceWords(surface, undefined, 410), /steps?/);
  assert.doesNotMatch(distanceWords(surface, 70, 1151), /[0-9]/);
  assert.equal(read(3.2, 600), undefined);
  assert.equal(update({status:"uncertain",timestampMs:601},601), undefined);
  assert.equal(read(.8, 800), undefined);
  assert.equal(read(.8, 1000), undefined);
  assert.match(distanceWords(read(.8, 1200), undefined, 1200),/Close surface/);
  assert.equal(read(.8,1200),undefined);
  assert.equal(read(.8,2400),undefined);
  assert.equal(read(.1,2600),undefined);
  for (const bad of [0,null,undefined,NaN,Infinity,-5,300,37.5]) assert.equal(validStep(bad),false);
});

test("distance readings and GPS commands stay in their own tool", () => {
  assert.ok(asksForDistance("How far is the chair?", "/detect"));
  assert.ok(asksForDistance("How far is this?", "/home"));
  assert.ok(!asksForDistance("How far is it?", "/walk"));
  assert.ok(!asksForDistance("How far to the next turn?", "/walk"));
  assert.ok(!asksForDistance("What is the distance to the bus stop?", "/home"));
  const events = [];
  queueDistance();
  const off = registerDistance(key=>events.push(key));
  assert.ok(handleDistanceCommand("How far?"));
  assert.ok(handleDistanceCommand("Stop measuring."));
  off();
  assert.ok(!handleDistanceCommand("How far?"));
  assert.deepEqual(events, ["start","read","stop"]);
  assert.ok(focusedControl("stop camera", "/detect"));
  assert.ok(focusedControl("pause guidance", "/walk"));
  assert.ok(!focusedControl("start camera", "/detect"));
  assert.ok(!focusedControl("stop camera", "/chat"));
  assert.ok(!focusedControl("the sign says stop camera", "/detect"));
});

test("one glimpse or a moving, duplicate or weak candidate is never confirmed", () => {
  const bowl={class_name:"bowl", box:[.17,.23,.55,.49],confidence:.75,position:"center"};
  const match={...bowl,box:[.19,.25,.5,.5]};
  const falseMatches=[{...bowl,position:"right"},{...bowl,confidence:.43},{...bowl,class_name:"cup"},
    {...bowl,box:[.17,.93,.12,.02]}, {...bowl,box:undefined}];
  assert.deepEqual(confirmedObjects([bowl],falseMatches),[]);
  assert.deepEqual(confirmedObjects([], [match]),[]);
  assert.deepEqual(confirmedObjects([bowl],[match,match]),[match]);
});

test("jolt cue ignores startup, slow motion, missing data and repeated impulses", () => {
  const check=makeImpactCheck();
  assert.equal(check(0,0,3.8,100),false);
  assert.equal(check(0,0,1.1,150),false);
  assert.equal(check(NaN,0,3.9,180),false);
  assert.equal(check(0,0,3.2,200),true);
  assert.equal(check(0,0,1,240),false);
  assert.equal(check(0,0,3.4,280),false);
  assert.equal(check(0,0,3.6,6500),false);
  assert.equal(check(0,0,1,6550),false);
  assert.equal(check(0,0,3.4,6600),true);
});

test("step comparison uses a deliberate, unit-bearing calibration only", () => {
  assert.equal(stepCommand("My step length is seventy centimeters."),70);
  assert.equal(stepCommand("set my step length to 56 cm"),56);
  assert.equal(stepCommand("my step length is sixty-five centimetres"),65);
  assert.equal(stepCommand("use meters only"),"clear");
  assert.equal(stepCommand("my step length is 3 meters"),"invalid");
  assert.equal(stepCommand("my step length is 72"),"invalid");
  assert.equal(stepCommand("my step length is 290 cm"),"invalid");
  assert.equal(stepCommand("I walked five steps"),null);
});
