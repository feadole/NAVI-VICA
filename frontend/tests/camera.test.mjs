import assert from "node:assert/strict";
import test from "node:test";
import { describeObjects, handleCameraCommand, isCareProfile, queueCamera, registerCamera } from "../lib/cameraVoice.ts";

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
    assert.equal(handleCameraCommand("read this"), false);
    assert.deepEqual(actions, ["start", "profiles", "mobility", "vision", "cognitive", "health", "in", "reset", "on", "describe", "stop"]);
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
  assert.match(describeObjects(photo, "mobility"), /see truck.*chair/);
  assert.match(describeObjects(photo, "vision"), /see plant.*door.*chair.*truck.*bottle/);
  assert.match(describeObjects(photo, "health"), /see bottle.*Check labels/);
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
