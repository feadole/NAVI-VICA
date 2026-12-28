/* global __dirname */
// Icon names can come from arrays, conditional expressions and provider maps.
// Include each string literal that matches a real glyph in an icon-bearing file.
const fs = require("node:fs");
const path = require("node:path");
const glyphs = require("@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json");
const root = path.resolve(__dirname, "..");
const names = new Set(["help"]);
for (const dir of ["app", "components", "lib"]) {
  const folder = path.join(root, dir);
  for (const file of fs.readdirSync(folder, { recursive: true })) {
    if (!/\.tsx?$/.test(file)) continue;
    const src = fs.readFileSync(path.join(folder, file), "utf8");
    if (!src.includes("Ionicons") && !src.includes("icon:")) continue;
    for (const [, name] of src.matchAll(/["'`]([a-z][a-z0-9-]*)["'`]/g)) {
      if (Object.hasOwn(glyphs, name)) names.add(name);
    }
  }
}
module.exports = Object.fromEntries([...names].sort().map(name => [name, glyphs[name]]));
if (require.main === module) process.stdout.write(JSON.stringify(module.exports));
