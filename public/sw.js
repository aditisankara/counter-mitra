// Minimal service worker: makes the app installable and work offline after the
// first load. Runtime cache (stale-while-revalidate) for same-origin GETs; the
// /api/* proxy is NEVER cached (speech must be live).

const CACHE = "counter-mitra-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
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
      const cached = await cache.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);

      if (cached) {
        e.waitUntil(network); // refresh in background
        return cached;
      }
      const net = await network;
      if (net) return net;
      if (req.mode === "navigate") {
        const idx = (await cache.match("/")) || (await cache.match("/index.html"));
        if (idx) return idx;
      }
      return new Response("offline", { status: 503 });
    })(),
  );
});
