import test from "node:test";
import assert from "node:assert/strict";
import {
  getReadingActive, handleReaderCommand, onReaderIdle, pauseReading, queueReading, queueScan,
  readingParts, registerReader, setReadingActive,
} from "../lib/reading.ts";

test("sentences, decimal amounts and paragraph boundaries remain intelligible", () => {
  assert.deepEqual(readingParts('Dr. Jones paid $1.25. "Is it late?"\nNo.\n\nNext line'), [
    "Dr. Jones paid $1.25.", '"Is it late?"', "No.", "Next line",
  ]);
  assert.deepEqual(readingParts("   \n  "), []);
});

test("long unpunctuated documents and emoji are kept in full", () => {
  const text = "This paragraph is long ".repeat(150).trim();
  const chunks = readingParts(text);
  assert.equal(chunks.join(" "), text);
  assert.ok(chunks.every(chunk => chunk.length <= 170));
  const emoji = "🎤".repeat(221);
  assert.equal(readingParts(emoji).join(""), emoji);
});

test("handoffs are consumed once and commands apply only to a focused reader", () => {
  const events = [];
  assert.equal(handleReaderCommand("next"), false);
  queueReading("Call my family. Pause. Open settings.");
  const off = registerReader(event => events.push(event));
  assert.deepEqual(events, [{ text: "Call my family. Pause. Open settings." }]);
  for (const phrase of ["Vica, next sentence!", "previous", "Please slow down", "resume reading", "start over", "read this"]) {
    assert.equal(handleReaderCommand(phrase), true);
  }
  assert.equal(handleReaderCommand("Read my last message"), false);
  assert.equal(handleReaderCommand("Next train to London"), false);
  assert.deepEqual(events.slice(1), ["next", "previous", "slower", "play", "restart", "scan"]);
  off();
  assert.equal(handleReaderCommand("pause"), false);
  const off2 = registerReader(event => events.push(event));
  assert.equal(events.length, 7);
  off2();
});

test("camera handoff, interruption and idle transitions do not duplicate", () => {
  queueScan();
  const events = [];
  const off = registerReader(event => events.push(event));
  const idle = onReaderIdle(() => events.push("idle"));
  setReadingActive(true);
  assert.equal(getReadingActive(), true);
  pauseReading();
  setReadingActive(false);
  setReadingActive(false);
  pauseReading();
  off();
  idle();
  assert.deepEqual(events, ["scan", "pause", "idle"]);
});
