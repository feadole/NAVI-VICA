// Package the Expo browser export for a separate, phone-friendly review URL.
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const root = process.argv[2] || "dist";
const web = join(root, "web");
const files = readdirSync(web, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name).slice(web.length).replaceAll("\\", "/"))
  .filter(name => /\.(js|ttf|woff2?|png|ico)$/.test(name) && name !== "/offline.js");

const icons = [192, 512].map(size => {
  const src = "install-" + size + ".png";
  copyFileSync(join("assets", "images", src), join(web, src));
  return { src: "/" + src, type: "image/png", sizes: size + "x" + size };
});
copyFileSync("scripts/vercel.preview.json", join(root, "vercel.json"));
writeFileSync(join(web, "manifest.webmanifest"), JSON.stringify({
  name: "NAVI-VICA", short_name: "NAVI-VICA", start_url: "/home", scope: "/",
  display: "standalone", background_color: "#0B1120", theme_color: "#0B1120", icons,
}));

const html = readFileSync(join(web, "index.html"), "utf8").replace("</head>", `
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/install-192.png" />
    <meta name="theme-color" content="#0B1120" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <script>if ("serviceWorker" in navigator) navigator.serviceWorker.register("/offline.js").catch(() => {});</script>
  </head>`);
writeFileSync(join(web, "index.html"), html);

// Only the known static app files belong in the offline cache. Never cache
// addresses, photos, routes, account pages, requests or third-party responses.
const shell = [...new Set([...files, "/index.html", "/manifest.webmanifest", ...icons.map(i => i.src)])].sort();
const revision = createHash("sha256").update(html + JSON.stringify(shell)).digest("hex").slice(0, 16);
writeFileSync(join(web, "offline.js"), `
const name = "navivica-preview-${revision}";
const files = ${JSON.stringify(shell)};
self.addEventListener("install", e => e.waitUntil(caches.open(name).then(c => c.addAll(files))));
self.addEventListener("activate", e => e.waitUntil((async () => {
  const outdated = (await caches.keys()).filter(k => k.startsWith("navivica-preview-") && k !== name);
  await Promise.all(outdated.map(k => caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET" || u.search) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => caches.open(name).then(c => c.match("/index.html"))));
  } else if (files.includes(u.pathname)) {
    e.respondWith(caches.open(name).then(async c => (await c.match(u.pathname)) || fetch(e.request)));
  }
});`);
