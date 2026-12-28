// Package the Expo browser export for a separate, phone-friendly review URL.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = process.argv[2] || "dist";
const web = join(root, "web");
const classic = fileURLToPath(new URL("../../web/",import.meta.url));
const combined = existsSync(join(classic, "auth.js")) && existsSync(join(classic, "index.html"));
const files = readdirSync(web, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name).slice(web.length).replaceAll("\\", "/"))
  .filter(name => /\.(js|png|ico)$/.test(name) && name !== "/offline.js" && !name.startsWith("/classic/"));

// Keep the original account store and optional care tools available at their
// own path. Copy only runtime files, never local setup files or credentials.
if (combined) {
  const runtime = ["app.js","auth.js","cloud.js","config.js","i18n.js","index.html","styles.css",
    "sw.js","sync.js","manifest.webmanifest","icons/icon-192.png","icons/icon-512.png",
    ...readdirSync(join(classic,"lang")).filter(name=>/^[a-z]{2}\.js$/.test(name)).map(name=>"lang/"+name)];
  for (const name of runtime) {
    const target = join(web,"classic",name);
    mkdirSync(dirname(target),{recursive:true});
    if (name === "index.html") {
      const source = readFileSync(join(classic,name),"utf8");
      writeFileSync(target,source.replace("<!-- mobile-link -->",
        '<a class="linkbtn" href="/">Use NAVI-VICA mobile</a>'));
    } else copyFileSync(join(classic,name),target);
  }
}

const icons = [192, 512].map(size => {
  const src = "install-" + size + ".png";
  copyFileSync(join("assets", "images", src), join(web, src));
  return { src: "/" + src, type: "image/png", sizes: size + "x" + size };
});
copyFileSync("scripts/vercel.preview.json", join(root, "vercel.json"));
writeFileSync(join(web, "manifest.webmanifest"), JSON.stringify({
  name: "NAVI-VICA", short_name: "NAVI-VICA", start_url: "/", scope: "/",
  display: "standalone", background_color: "#0B1120", theme_color: "#0B1120", icons,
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
    ${combined ? '<meta name="vica-classic" content="/classic/index.html" />' : ""}
    <style id="vica-fonts">${faces}</style>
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
  if (u.origin !== location.origin || e.request.method !== "GET" || u.search || u.pathname.startsWith("/classic")) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => caches.open(name).then(c => c.match("/index.html"))));
  } else if (files.includes(u.pathname)) {
    e.respondWith(caches.open(name).then(async c => (await c.match(u.pathname)) || fetch(e.request)));
  }
});`);
