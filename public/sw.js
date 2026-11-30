// Minimal service worker: makes the app installable and work offline after the
// first load. Runtime cache (stale-while-revalidate) for same-origin GETs; the
// /api/* proxy is NEVER cached (speech must be live).

const CACHE = "counter-mitra-v2";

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

      // Navigations (the HTML) are NETWORK-FIRST, so a new build loads on the
      // next reload instead of being pinned to a stale cached page. Falls back
      // to cache only when offline.
      if (req.mode === "navigate") {
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.status === 200) cache.put(req, fresh.clone());
          return fresh;
        } catch {
          return (
            (await cache.match(req)) ||
            (await cache.match("/")) ||
            (await cache.match("/index.html")) ||
            new Response("offline", { status: 503 })
          );
        }
      }

      // Hashed assets are immutable -> stale-while-revalidate is safe and fast.
      const cached = await cache.match(req);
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
