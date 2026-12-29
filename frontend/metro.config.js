// metro.config.js
const { getDefaultConfig } = require("expo/metro-config");
const path = require('path');
const { FileStore } = require('metro-cache');

const config = getDefaultConfig(__dirname);
// Supabase and SMS availability are compiled into the browser export. Refresh
// cached transforms when the public build settings change between deployments.
const settings = Object.entries(process.env)
  .filter(([name]) => name.startsWith("EXPO_PUBLIC_"))
  .sort(([a],[b]) => a.localeCompare(b));
config.cacheVersion = (config.cacheVersion || "") + require("node:crypto")
  .createHash("sha256").update(JSON.stringify([settings, require("./app.json")])).digest("hex");

// Keep Expo's icon implementation on native. Web previews render inline paths,
// independent of font requests, browser font settings and private-use glyphs.
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === "web" && name === "@expo/vector-icons/Ionicons") {
    return { type: "sourceFile", filePath: path.resolve(__dirname, "components/Ionicons.web.tsx") };
  }
  return (resolve || context.resolveRequest)(context, name, platform);
};

// Use a stable on-disk store (shared across web/android)
const root = process.env.METRO_CACHE_ROOT || path.join(__dirname, '.metro-cache');
config.cacheStores = [
  new FileStore({ root: path.join(root, 'cache') }),
];


// Reduce the number of workers to decrease resource usage
config.maxWorkers = 2;

module.exports = config;
