import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import iconNames from "../scripts/web-icon-names.cjs";

const paths = JSON.parse(readFileSync(new URL("../assets/web-icons.json", import.meta.url), "utf8"));

test("all web navigation, camera, playback and dynamically selected icons have inline shapes", () => {
  const required = new Set([...Object.keys(iconNames), "mic", "stop", "home", "add", "remove", "arrow-back"]);
  for (const name of required) {
    assert.match(paths[name] ?? "", /^M.+Z$/, name + " is missing. Run python3 scripts/web-icons.py");
    assert.doesNotMatch(paths[name], /[^MmLlHhVvZzCcQqSsTtAa0-9.,\s+-]/);
  }
  assert.notEqual(paths.mic, paths.stop);
  assert.notEqual(paths.add, paths.remove);
});
