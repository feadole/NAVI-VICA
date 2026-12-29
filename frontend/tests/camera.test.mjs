import assert from "node:assert/strict";
import test from "node:test";
import { cropFrame, sceneRequest, quietCamera, sceneReport, describeObjects, handleCameraCommand, isCareProfile, queueCamera, registerCamera } from "../lib/cameraVoice.ts";

test("camera starts only on request, profile commands require focus and uploads stay manual", () => {
  const actions = [];
  assert.equal(handleCameraCommand("mobility mode"), false);
  queueCamera();
  const off = registerCamera(action => actions.push(action));
  try {
    for (const text of ["List profiles", "Vica, mobility mode!", "use vision", "switch to cognitive profile",
      "select health priority", "zoom in", "reset zoom", "torch on", "send photo", "stop camera"]) {
      assert.equal(handleCameraCommand(text), true, text);
    }
    assert.equal(handleCameraCommand("open health"), false);
    assert.equal(handleCameraCommand("read this"), true);
    assert.deepEqual(actions, ["start", "profiles", "mobility", "vision", "cognitive", "health", "in", "reset", "on", "describe", "stop", "read"]);
  } finally { off(); }
  assert.equal(handleCameraCommand("zoom in"), false);
});

const object = (class_name, position, confidence) => ({ class_name, position, confidence });
const photo = {
  detections: [
    object("bottle", "right", .8), object("door", "center", .9),
    object("plant", "left", .95), object("chair", "center", .65),
    object("truck", "right", .85), object("bed", "right", .1),
  ],
  ai_description: "Safe to cross. Move forward.",
};

test("profiles prioritize obstacles, spatial detail, room landmarks or equipment", () => {
  assert.match(describeObjects(photo, "mobility"), /see a truck.*chair/);
  assert.match(describeObjects(photo, "vision"), /see a plant.*door.*chair.*truck.*bottle/);
  assert.match(describeObjects(photo, "health"), /see a bottle.*Check labels/);
  const short = describeObjects(photo, "cognitive");
  assert.match(short, /door.*chair/);
  assert.doesNotMatch(short, /bottle|truck|plant/);
  for (const profile of ["vision", "mobility", "cognitive", "health"]) {
    assert.doesNotMatch(describeObjects(photo, profile), /bed|cross|forward/);
  }
});

test("unknown priorities, missing server and low confidence cannot imply a clear path", () => {
  assert.equal(isCareProfile("constructor"), false);
  assert.equal(isCareProfile("health"), true);
  assert.match(describeObjects(null, "vision"), /unavailable/);
  assert.match(describeObjects({ detections: [object("stairs", "left", .4)] }, "mobility"), /miss hazards/);
});

test("live requests use a fresh image, repeat and pause stay separate, stop voice cancels narration", () => {
  const actions = [];
  assert.ok(sceneRequest.test("What’s in front of me?"));
  assert.ok(sceneRequest.test("What do you see?"));
  assert.equal(sceneRequest.test("I wrote look around in my notes"), false);
  const off = registerCamera(action => actions.push(action));
  try {
    for (const sentence of ["Hey VICA, what can you see?", "describe again", "repeat", "keep describing",
      "pause descriptions", "read this", "what does this say?"]) assert.ok(handleCameraCommand(sentence));
    quietCamera();
    assert.deepEqual(actions, ["describe","describe","repeat","auto","pause","read","read","quiet"]);
  } finally { off(); }
});

test("web scanning follows the visible crop and digital zoom in both orientations", () => {
  assert.deepEqual(cropFrame(900, 1200, 300, 200, 1), {x:0,y:300,w:900,h:600});
  assert.deepEqual(cropFrame(1200, 900, 200, 300, 2), {x:450,y:225,w:300,h:450});
  assert.throws(() => cropFrame(0, 0, 350, 220, 1));
});

test("explicit scene requests start hands-free, including focused or deferred named searches", () => {
  for (const phrase of ["detect something", "Can you detect an object?", "Detect obstacles in front of me",
    "detect a chair", "What’s around me?", "scan my surroundings", "look for my phone", "detect a bus"]) {
    assert.ok(sceneRequest.test(phrase), phrase);
  }
  for (const phrase of ["do not detect", "detect a scam", "find the nearest pharmacy", "is it safe to cross",
    "read this", "what's around me tomorrow", "I want to say detect a chair"]) {
    assert.equal(sceneRequest.test(phrase), false, phrase);
  }
  const commands = [];
  queueCamera("Please detect chairs");
  const off = registerCamera((action, target) => commands.push([action, target]));
  try {
    assert.ok(handleCameraCommand("VICA, detect my phone!"));
    assert.ok(handleCameraCommand("describe again"));
    assert.ok(handleCameraCommand("what's around me"));
    queueCamera("Detect a sofa");
    assert.ok(handleCameraCommand("stop detecting"));
    assert.deepEqual(commands, [
      ["start", "chair"], ["describe", "cell phone"], ["describe", undefined],
      ["describe", ""], ["start", "couch"], ["stop", undefined],
    ]);
  } finally { off(); }
});

test("guidance is stationary, image-relative, and never reads model instructions as objects", () => {
  const shot = { detections: [
    object("book", "left", .98), object("chair", "center", .82),
    object("walk forward", "left", .98), object("truck", "right", .2),
  ], ai_description: "You can cross now." };
  const report = sceneReport(shot, "vision", "chair");
  assert.match(report.text, /camera view.*chair in the center.*Pause.*mobility aid/);
  assert.doesNotMatch(report.text, /forward|cross|steps?|meters?|truck/);
  assert.match(sceneReport(shot, "health", "cell phone").text, /couldn’t confirm a cell phone/);
  assert.match(sceneReport(photo, "vision").text, /traffic or crossings/);
  assert.match(sceneReport({ detections: [] }, "mobility").text, /miss hazards.*Stay in place/);
  assert.doesNotMatch(sceneReport(shot, "vision", "turn left").text, /turn left/);
});

test("continuous descriptions ignore score jitter and respond to position changes", () => {
  const scan = (a,b,position) => sceneReport({ detections: [
    object("cup", position, a), object("fork", "right", b),
  ] }, "vision").key;
  assert.equal(scan(.71,.91,"right"), scan(.95,.86,"right"));
  assert.notEqual(scan(.71,.91,"right"), scan(.95,.86,"center"));
});
