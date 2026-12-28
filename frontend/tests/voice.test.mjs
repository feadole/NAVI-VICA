import test from "node:test";
import assert from "node:assert/strict";
import { extractRequest, parseReminder } from "../lib/voiceCommands.ts";
import { registerCamera, queueCamera, handleCameraCommand } from "../lib/cameraVoice.ts";

test("wake phrases are prefixes, never arbitrary background text", () => {
  assert.equal(extractRequest("It's a nice day, VICA.", true), null);
  assert.equal(extractRequest("Victoria, open settings", true), null);
  assert.equal(extractRequest("Hey, NAVI-VICA, read this!", true), "read this!");
  assert.equal(extractRequest("Vika", true), "");
  assert.equal(extractRequest("Привет, Вика! Прочитай это", true), "Прочитай это");
  assert.equal(extractRequest("What time is it?", false), "What time is it?");
});

test("named daily reminders parse both time orders and midday correctly", () => {
  assert.deepEqual(parseReminder("Remind me to take vitamins at 8 am."), { name:"vitamins", hour:8, minute:0 });
  assert.deepEqual(parseReminder("Remind me at 9:15 p.m. to take my pills"), { name:"pills", hour:21, minute:15 });
  assert.deepEqual(parseReminder("Set a reminder for 12 AM to drink water"), { name:"drink water", hour:0, minute:0 });
  assert.deepEqual(parseReminder("Add an alarm for lunch at 12 pm"), { name:"lunch", hour:12, minute:0 });
});

test("ambiguous schedules and invalid times cannot become a daily reminder", () => {
  for (const request of ["at 25:00", "at 7:65", "at 13 pm", "at 8 and at 9", "at 9 on weekdays", "tomorrow at 9", "in 5 minutes"]) {
    assert.equal(parseReminder("remind me to take vitamins "+request),null,request);
  }
  assert.equal(parseReminder("Set a reminder at 8"),null);
});
test("magnifier only receives spoken commands when focused", () => {
  const events = [];
  assert.equal(handleCameraCommand("zoom in"),false);
  queueCamera();
  const unbind = registerCamera(e=>events.push(e));
  assert.equal(handleCameraCommand("read this"),true);
  for (const text of ["zoom in", "flashlight on","zoom out", "stop camera"]) assert.ok(handleCameraCommand(text));
  unbind();
  assert.equal(handleCameraCommand("start camera"),false);
  assert.deepEqual(events,["start","read","in","on","out","stop"]);
});
