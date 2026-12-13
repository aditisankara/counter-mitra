// Takes in the app's diary (src/diary/diary.ts): what it did, step by step, so a
// problem on a phone can be traced. Write-only from outside: there is no way to read
// it back over the web. Used by server/index.mjs and the Cloudflare Worker, which
// pass in a store ({ add, count, prune }).

const DAY = 86_400_000;
export const KEEP_DAYS = 14;
const MAX_BYTES = 120_000, MAX_ENTRIES = 150;
// The site is public, so nobody may fill the store.
const PER_PHONE = 600, EVERYONE = 6000;

const clean = (e) => {
  if (!e || !Number.isInteger(e.n) || !Number.isFinite(e.t) || typeof e.k !== "string") return null;
  const out = { n: e.n, t: e.t, k: e.k.slice(0, 60) };
  if (typeof e.r === "string") out.r = e.r.slice(0, 20);
  if (e.d && typeof e.d === "object" && !Array.isArray(e.d)) {
    out.d = Object.fromEntries(Object.entries(e.d).slice(0, 20).flatMap(([k, v]) =>
      typeof v === "string" ? [[k.slice(0, 30), v.slice(0, 300)]] : typeof v === "number" || typeof v === "boolean" ? [[k.slice(0, 30), v]] : []));
  }
  return out;
};

export function createDiary({ store, now = () => Date.now() }) {
  return {
    async handle(body, bytes = 0) {
      if (bytes > MAX_BYTES) return { status: 413, body: { error: "too_big" } };
      const { device, build, entries } = body ?? {};
      if (typeof device !== "string" || !/^[a-z0-9]{8}$/.test(device) || !Array.isArray(entries)) return { status: 400, body: { error: "bad_request" } };
      const rows = entries.slice(0, MAX_ENTRIES).map(clean).filter(Boolean);
      if (!rows.length) return { status: 400, body: { error: "bad_request" } };
      const since = now() - DAY;
      if ((await store.count(since, device)) >= PER_PHONE || (await store.count(since)) >= EVERYONE) return { status: 429, body: { error: "too_many" } };
      await store.add({ at: now(), device, build: String(build ?? "").slice(0, 20), entries: JSON.stringify(rows) });
      return { status: 200, body: { ok: true } };
    },
    prune: () => store.prune(now() - KEEP_DAYS * DAY),
  };
}

/** Cloudflare D1. Table: see scripts/diary.sql. */
export const d1Store = (db) => ({
  add: (r) => db.prepare("INSERT INTO diary (at, device, build, entries) VALUES (?, ?, ?, ?)").bind(r.at, r.device, r.build, r.entries).run(),
  count: async (since, device) => (await (device
    ? db.prepare("SELECT COUNT(*) AS n FROM diary WHERE device = ? AND at > ?").bind(device, since)
    : db.prepare("SELECT COUNT(*) AS n FROM diary WHERE at > ?").bind(since)).first())?.n ?? 0,
  prune: (before) => db.prepare("DELETE FROM diary WHERE at < ?").bind(before).run(),
});
