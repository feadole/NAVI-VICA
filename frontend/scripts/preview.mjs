// Package the Expo browser export for a separate, phone-friendly review URL.
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { createHash } from "node:crypto";

const root = process.argv[2] || "dist";
const web = join(root, "web");
const files = readdirSync(web, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name).slice(web.length).replaceAll("\\", "/"))
  .filter(name => /\.(js|png|ico|mp3)$/.test(name) && name !== "/offline.js" && !name.startsWith("/classic/"));

const icons = [192, 512].map(size => {
  const src = "install-" + size + ".png";
  copyFileSync(join("assets", "images", src), join(web, src));
  return { src: "/" + src, type: "image/png", sizes: size + "x" + size };
});
copyFileSync("scripts/vercel.preview.json", join(root, "vercel.json"));
writeFileSync(join(web, "manifest.webmanifest"), JSON.stringify({
  name: "NAVI-VICA", short_name: "NAVI-VICA", start_url: "/", scope: "/",
  display: "standalone", background_color: "#F7F6F1", theme_color: "#F7F6F1", icons,
}));

// A protected preview may not serve separate font requests in an in-app browser.
// Include just the four body and heading faces in the page and its offline copy.
const faces = [
  ["manrope", "Manrope", "700Bold"], ["manrope", "Manrope", "800ExtraBold"],
  ["atkinson-hyperlegible", "AtkinsonHyperlegible", "400Regular"],
  ["atkinson-hyperlegible", "AtkinsonHyperlegible", "700Bold"],
].map(([folder, family, weight]) => {
  const name = family + "_" + weight;
  const data = readFileSync(join("node_modules", "@expo-google-fonts", folder, weight, name + ".ttf"));
  return `@font-face{font-family:${name};font-display:swap;src:url(data:font/ttf;base64,${data.toString("base64")}) format("truetype")}`;
}).join("\n");

const html = readFileSync(join(web, "index.html"), "utf8").replace("</head>", `
    <style id="vica-fonts">${faces}</style>
    <style>
      :focus-visible { outline: 3px solid #197966 !important; outline-offset: -3px; box-shadow: inset 0 0 0 5px white; }
      body { background: #F7F6F1; }
    </style>
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/install-192.png" />
    <meta name="theme-color" content="#F7F6F1" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <script>
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/offline.js").catch(() => {});
        navigator.serviceWorker.getRegistrations().then(all => all.forEach(reg => {
          if (new URL(reg.scope).pathname === "/classic/" && reg.active?.scriptURL.endsWith("/classic/sw.js")) reg.unregister();
        })).catch(() => {});
      }
    </script>
  </head>`);
writeFileSync(join(web, "index.html"), html);

// Only the known static app files belong in the offline cache. Never cache
// addresses, photos, routes, account pages, requests or third-party responses.
const shell = [...new Set([...files, "/index.html", "/manifest.webmanifest", ...icons.map(i => i.src)])].sort();
const digest = createHash("sha256").update(html + JSON.stringify(shell));
for (const path of shell) if (path.endsWith(".mp3")) digest.update(readFileSync(join(web, path)));
const revision = digest.digest("hex").slice(0, 16);

// Safari probes media with a small byte range before requesting the full
// track. A cached 200 response to that probe can leave the greeting silent.
async function mediaRange(response, range) {
  const request = /^bytes=(\d+)-(\d*)$/i.exec(range);
  if (!request) return response;
  const data = await response.arrayBuffer();
  const start = Number(request[1]);
  const end = Math.min(request[2] ? Number(request[2]) : Infinity, data.byteLength - 1);
  if (start > end) return new Response(null, {status:416, headers:{"Content-Range":"bytes */"+data.byteLength}});
  return new Response(data.slice(start, end+1), { status: 206, headers:{
    "Content-Type":"audio/mpeg", "Accept-Ranges":"bytes",
    "Content-Length":String(end-start+1), "Content-Range":"bytes "+start+"-"+end+"/"+data.byteLength,
  }});
}
writeFileSync(join(web, "offline.js"), `
const mediaRange = ${mediaRange.toString()};
const name = "navivica-preview-${revision}";
const files = ${JSON.stringify(shell)};
self.addEventListener("install", e => e.waitUntil(caches.open(name).then(c => c.addAll(files))));
self.addEventListener("activate", e => e.waitUntil((async () => {
  const outdated = (await caches.keys()).filter(k => (k.startsWith("navivica-preview-") || /^navi-vica-(?:classic-)?v[0-9]+$/.test(k)) && k !== name);
  await Promise.all(outdated.map(k => caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET" || u.search) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => caches.open(name).then(c => c.match("/index.html"))));
  } else if (files.includes(u.pathname)) {
    e.respondWith(caches.open(name).then(async c => {
      const cached = await c.match(u.pathname);
      if (!cached) return fetch(e.request);
      const range = e.request.headers.get("Range");
      return range && u.pathname.endsWith(".mp3") ? mediaRange(cached, range) : cached;
    }));
  }
});`);
