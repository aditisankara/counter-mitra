// Minimal service worker: makes the app installable and work offline after the
// first load. Runtime cache (stale-while-revalidate) for same-origin GETs; the
// /api/* proxy is NEVER cached (speech must be live).

const CACHE = "counter-mitra-v4";
// Spoken replies saved by the app (src/speech/tts.ts). Not ours to clear.
const KEEP = [CACHE, "counter-mitra-voice-v1"];
// Wait this long for a fresh page before opening the saved one.
const PAGE_WAIT_MS = 1200;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // ignore cross-origin
  if (url.pathname.startsWith("/api/")) return; // never cache the proxy

  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);

      // Navigations (the HTML) are NETWORK-FIRST, so a new build loads on the
      // next reload instead of being pinned to a stale cached page. On a slow or
      // missing connection the saved page opens, and the new one is used next time.
      if (req.mode === "navigate") {
        const saved =
          (await cache.match(req)) ||
          (await cache.match("/")) ||
          (await cache.match("/index.html"));
        const fresh = fetch(req).then((res) => {
          if (res && res.status === 200) cache.put(req, res.clone());
          return res;
        });
        if (!saved) return fresh.catch(() => new Response("offline", { status: 503 }));
        e.waitUntil(fresh.catch(() => undefined));
        const late = new Promise((done) => setTimeout(() => done(saved), PAGE_WAIT_MS));
        return Promise.race([fresh.catch(() => saved), late]);
      }

      const cached = await cache.match(req);
      // Built files carry a hash in their name and never change: no need to ask.
      if (cached && url.pathname.startsWith("/assets/")) return cached;
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      if (cached) {
        e.waitUntil(network);
        return cached;
      }
      return (await network) || new Response("offline", { status: 503 });
    })(),
  );
});
