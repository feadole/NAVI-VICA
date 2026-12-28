import assert from "node:assert/strict";
import test from "node:test";
import { readCenterDepth } from "../lib/depthReading.ts";

const frame = () => ({ status: "samples", timestampMs: 9800, samples: Array(25).fill(1.42) });
const read = event => readCenterDepth(event, 10000);
function unknown(event) {
  const reading = read(event);
  assert.equal(reading.status, "uncertain");
  assert.ok(!("meters" in reading));
}

test("measured distance uses only the median of a consistent high-confidence patch", () => {
  const sample = frame();
  sample.samples[0] = 1.4;
  sample.samples[12] = 1.44;
  sample.samples[10] = 0;
  assert.deepEqual(read(sample), { status: "measured", meters: 1.42, timestampMs: 9800 });
  for (const limit of [.25, 5]) {
    const reading = read({ ...frame(), samples: Array(25).fill(limit) });
    assert.equal(reading.meters, limit);
  }
});

test("incomplete center, weak coverage, near or distant returns and surface edges are inconclusive", () => {
  for (const value of [0, -1, .24, 5.01, Infinity, NaN, 1.2, 1.9, "1.42"]) {
    const event = frame();
    event.samples[12] = value;
    unknown(event);
  }
  const sparse = frame();
  sparse.samples.fill(0, 0, 5);
  unknown(sparse);
  unknown({ ...frame(), samples: [1.42] });
  unknown({ ...frame(), samples: null });
});

test("delayed, future, unavailable and synthetic readings cannot be announced as measured", () => {
  for (const timestampMs of [9000, 10001, undefined, NaN]) unknown({ ...frame(), timestampMs });
  unknown({ status: "measured", meters: 1.42, timestampMs: 9800 });
  for (const status of ["tracking", "interrupted", "denied", "unavailable", "uncertain"]) {
    assert.deepEqual(read({ ...frame(), status }), { status, timestampMs: 10000 });
  }
});
