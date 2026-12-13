// Minimal service worker: makes the app installable and work offline after the
// first load. Runtime cache (stale-while-revalidate) for same-origin GETs; the
// /api/* proxy is NEVER cached (speech must be live).

const CACHE = "counter-mitra-v7";
// Saved by the app: spoken replies (src/speech/tts.ts) and what offline voice
// needs (src/offline/files.ts). Not ours to clear.
const KEEP = [CACHE, "counter-mitra-voice-v1", "counter-mitra-offline-v2", "counter-mitra-alerts"];
// Wait this long for a fresh page before opening the saved one.
const PAGE_WAIT_MS = 1200;

/**
 * Save a page together with every file it needs, and the page last: a saved page
 * whose files are missing opens as a blank screen with no internet.
 */
async function saveApp(cache, page) {
  const files = new Set((await page.clone().text()).match(/\/assets\/[\w.-]+\.(?:js|css)/g) ?? []);
  for (const f of files) {
    let res = await cache.match(f);
    if (!res) {
      res = await fetch(f);
      if (!res.ok) throw new Error(f);
      await cache.put(f, res.clone());
    }
    // Screens that load later (owner, lab, offline voice) are named inside the main file.
    if (f.endsWith(".js")) {
      for (const [, name] of (await res.text()).matchAll(/["'`/]([\w]+-[\w-]{8}\.(?:js|css))["'`]/g)) files.add(`/assets/${name}`);
    }
  }
  await cache.put("/", page);
}

self.addEventListener("install", (e) => {
  self.skipWaiting();
  // One visit is enough to open with no internet from then on.
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await saveApp(cache, await fetch("/", { cache: "no-cache" }));
      await cache.addAll(["/manifest.webmanifest", "/icon.svg", "/icon-192.png"]);
    })().catch(() => undefined),
  );
});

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
  // Large files the app keeps itself. Saving them here too would double the space.
  if (url.pathname.startsWith("/offline/") || url.pathname.endsWith(".wasm")) return;

  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);

      // Navigations (the HTML) are NETWORK-FIRST, so a new build loads on the
      // next reload instead of being pinned to a stale cached page. On a slow or
      // missing connection the saved page opens, and the new one is used next time.
      if (req.mode === "navigate") {
        const saved = await cache.match("/");
        const fresh = fetch(req).then((res) => {
          if (res && res.status === 200) e.waitUntil(saveApp(cache, res.clone()).catch(() => undefined));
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

// A push carries nothing but "wake up": what to show is asked from our own server.
self.addEventListener("push", (e) => {
  e.waitUntil(
    (async () => {
      let notice = null;
      try {
        const id = await (await (await caches.open("counter-mitra-alerts")).match("/alerts-id")).text();
        const res = await fetch("/api/alerts/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        });
        if (res.ok) notice = (await res.json()).notice;
      } catch { /* show the general message */ }
      // Phones stop delivering to an app that gets a push and shows nothing.
      await self.registration.showNotification(notice?.title ?? "A mandi rate has gone up", {
        body: notice?.body ?? "Open Counter Mitra to review your prices.",
        icon: "/icon-192.png",
        tag: "price-alert",
        renotify: true,
      });
    })(),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window" });
      if (!open) return self.clients.openWindow("/#owner");
      await open.focus();
      return open.navigate("/#owner").catch(() => undefined);
    })(),
  );
});
