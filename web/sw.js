// The original web client and mobile preview can share an origin. Only keep
// this client's public shell here. Exclude reset URLs, APIs and map queries.
const CACHE = "navi-vica-classic-v22";
const LANGS = ["ar","de","es","fa","fr","hi","it","ja","ko","nl","pl","pt","sv","tr","uk","zh"];
const SHELL = ["./","index.html","styles.css","app.js","auth.js","cloud.js","sync.js","config.js","i18n.js","manifest.webmanifest","icons/icon-192.png","icons/icon-512.png"];
const packs = LANGS.map(lang => "lang/" + lang + ".js");
const publicFiles = new Set([...SHELL,...packs].map(path => new URL(path, self.registration.scope).href));
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    await Promise.allSettled(packs.map(path => cache.add(path)));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => /^navi-vica-(?:classic-)?v\d+$/.test(key) && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || !publicFiles.has(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok && !response.redirected) await cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch { return (await cache.match(request)) || Response.error(); }
  })());
});
