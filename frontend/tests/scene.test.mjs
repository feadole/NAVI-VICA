import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { decodeNative } from "../lib/sceneDecode.ts";

const source = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const worker = source("public/vica-vision-1.js");
const browser = runInNewContext(worker + "\n({decode,assets,classes})", { self: {} });
const frame = [0, 80, 640, 480];
const [left, top, width, height] = frame;

test("both runtimes use the same verified model and all 80 object labels", () => {
  const native = source("lib/scene.ts");
  const [url, base64] = browser.assets[3];
  assert.ok(native.includes(url));
  assert.ok(native.includes(Buffer.from(base64, "base64").toString("hex")));
  assert.equal(browser.classes.length, 80);
  for (let c = 0; c < 80; c++) {
    const [item] = decodeNative({ frame, rows: [[c, .9, 300, 240, 100, 100]] });
    assert.equal(item.class_name, browser.classes[c]);
  }
});

test("mobile detections match browser positions, clipping and duplicate filtering", () => {
  const rows = [
    [45, .87, 30, 180, 90, 130], [45, .68, 34, 179, 91, 128],
    [42, .84, 300, 260, 140, 25], [58, .77, 550, 76, 80, 100],
    [2, .14, 490, 180, 200, 80], [4, .94, 100, 10, 40, 30],
  ];
  const data = new Float32Array(84 * 8400);
  rows.forEach(([label,score,x,y,w,h], i) => {
    [x,y,w,h].forEach((value,k) => { data[8400*k + i] = value; });
    data[(label+4)*8400 + i] = score;
  });
  const expected = browser.decode({data, dims:[1,84,8400]}, {left, top, width, height});
  const result = decodeNative({frame, rows:rows.map(row => row.map(Math.fround))});
  assert.deepEqual(result, JSON.parse(JSON.stringify(expected)));
  assert.deepEqual(result.map(d => [d.class_name, d.position]),
    [["bowl","left"],["fork","center"],["potted plant","right"]]);
  assert.ok(result.every(d => !("distance" in d)));
});

test("empty, malformed and non-finite candidates do not yield an object", () => {
  assert.throws(() => decodeNative({frame:[0,0,0,0], rows:[]}));
  const bad = [[1,NaN,0,0,10,5], [2, .96, 0, 0, -5, 5], [71,1.3,1,1,5,5], [90,.94,0,0,20,20]];
  assert.deepEqual(decodeNative({frame, rows:bad}), []);
});
