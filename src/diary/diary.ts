// A diary of what the app did, step by step, so "it stopped working" can be traced
// to the exact step. It is always kept on the phone (the last few hundred entries,
// offline too). It is sent to our own server only where that is switched on.
//
// Never in it: recordings, the PIN, keys, phone numbers.

export interface Entry {
  /** Counts up for ever on this phone, so nothing is sent twice. */
  n: number;
  t: number;
  /** What happened, e.g. "ask", "api stt", "answer". */
  k: string;
  /** The question it belongs to. */
  r?: string;
  d?: Record<string, unknown>;
}

const KEY = "diary", SENT = "diary-sent", DEVICE = "diary-device", SHARE = "diary-share", ALIVE = "diary-alive";
const MAX = 400;
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage off or full */ } };

let entries: Entry[] = (() => {
  try { const x = JSON.parse(read(KEY) ?? "[]"); return Array.isArray(x) ? x : []; } catch { return []; }
})();
let next = Math.max(entries[entries.length - 1]?.n ?? 0, Number(read(SENT)) || 0) + 1;
let request: string | undefined;

export const deviceId = (() => {
  const old = read(DEVICE);
  if (old && /^[a-z0-9]{8}$/.test(old)) return old;
  const id = Array.from({ length: 8 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(Math.random() * 31)]).join("");
  write(DEVICE, id);
  return id;
})();

/** Which build is running: the name of the main script, e.g. "Cu9tPshj". */
const build = () => (typeof document === "undefined" ? "" : /index-([\w-]+)\.js/.exec(document.querySelector<HTMLScriptElement>('script[src*="/assets/index-"]')?.src ?? "")?.[1]) ?? "dev";

const short = (v: unknown): unknown =>
  typeof v === "string" ? v.slice(0, 300) : v instanceof Error ? `${v.name}: ${v.message}`.slice(0, 300)
    : typeof v === "number" ? Math.round(v * 100) / 100 : v;

let saving = 0;
function save(now = false): void {
  if (typeof window === "undefined") return;
  window.clearTimeout(saving);
  const put = () => write(KEY, JSON.stringify(entries));
  if (now) put(); else saving = window.setTimeout(put, 150);
}

/** Write something down. Never throws. `now` survives the app dying a moment later. */
export function note(k: string, d?: Record<string, unknown>, now = false): void {
  try {
    const e: Entry = { n: next++, t: Date.now(), k };
    if (request) e.r = request;
    if (d) e.d = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined && v !== null).map(([a, v]) => [a, short(v)]));
    entries.push(e);
    if (entries.length > MAX) entries = entries.slice(-MAX);
    save(now);
    sendSoon();
  } catch { /* the diary must never get in the way */ }
}

/** Everything noted until `endRequest` belongs to this question. */
export function beginRequest(screen: "counter" | "owner", d: Record<string, unknown>): void {
  request = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  note("ask", { screen, ...d }, true);
}
export function endRequest(k: string, d: Record<string, unknown>): void {
  note(k, d, true);
  const done = request;
  // The spoken reply follows a moment later and belongs to it too.
  setTimeout(() => { if (request === done) request = undefined; }, 4000);
}

export const diary = (): readonly Entry[] => entries;

// ── Sending ─────────────────────────────────────────────────────────────────

/** On in the iPhone app, which only the team has. Anyone else chooses. */
const inApp = () => typeof window !== "undefined" && "counterMitraFile" in window;
export const sharing = () => { const s = read(SHARE); return s ? s === "1" : inApp(); };
export function setSharing(on: boolean): void { write(SHARE, on ? "1" : "0"); if (on) void send(); }

const EVERY_MS = 10_000;
let timer = 0, lastSend = 0, sending = false;
function sendSoon(): void {
  if (typeof window === "undefined" || timer || !sharing()) return;
  timer = window.setTimeout(() => { timer = 0; void send(); }, Math.max(2500, lastSend + EVERY_MS - Date.now()));
}

export async function send(): Promise<void> {
  if (sending || !sharing() || navigator.onLine === false) return;
  const from = Number(read(SENT)) || 0;
  const batch = entries.filter((e) => e.n > from).slice(0, 150);
  if (!batch.length) return;
  sending = true;
  lastSend = Date.now();
  try {
    const res = await fetch("/api/diary", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device: deviceId, build: build(), entries: batch }), signal: AbortSignal.timeout(10_000),
    });
    // Refused for good (too big, too many today): skip it rather than try for ever.
    if (res.ok || res.status === 400 || res.status === 413) write(SENT, String(batch[batch.length - 1].n));
  } catch { /* offline: it goes when the connection is back */ }
  sending = false;
}

// ── The app as a whole ──────────────────────────────────────────────────────

/** Call once, first thing. */
export function startDiary(): void {
  const alive = read(ALIVE);
  // Still marked as on screen: it did not close, it died.
  if (alive) note("last run died on screen", { lastSeen: alive, lastStep: entries[entries.length - 1]?.k });
  const standalone = matchMedia?.("(display-mode: standalone)").matches;
  note("open", {
    build: build(), where: inApp() ? "iphone app" : standalone ? "home screen" : "browser", online: navigator.onLine,
    savedPage: Boolean(navigator.serviceWorker?.controller), browser: navigator.userAgent, screen: `${innerWidth}x${innerHeight}`,
  }, true);
  void (async () => {
    const est = await navigator.storage?.estimate?.().catch(() => undefined);
    const saved = typeof caches === "undefined" ? null : Object.fromEntries(await Promise.all((await caches.keys()).map(async (k) => [k, (await (await caches.open(k)).keys()).length])));
    note("storage", { usedMB: (est?.usage ?? 0) / 1e6, limitMB: (est?.quota ?? 0) / 1e6, kept: await navigator.storage?.persisted?.().catch(() => undefined), files: JSON.stringify(saved) });
  })().catch((e) => note("storage failed", { error: e }));

  const here = () => { if (document.hidden) { try { localStorage.removeItem(ALIVE); } catch { /* off */ } } else write(ALIVE, new Date().toISOString()); };
  here();
  window.setInterval(() => { if (!document.hidden) here(); }, 15_000);
  document.addEventListener("visibilitychange", () => { note(document.hidden ? "hidden" : "shown", undefined, true); here(); if (!document.hidden) void send(); });
  window.addEventListener("pagehide", () => { try { localStorage.removeItem(ALIVE); } catch { /* off */ } save(true); });
  window.addEventListener("online", () => { note("phone says online"); void send(); });
  window.addEventListener("offline", () => note("phone says offline"));
  window.addEventListener("error", (e) => note("ERROR", { error: e.message, at: `${e.filename?.split("/").pop()}:${e.lineno}:${e.colno}`, stack: (e.error as Error | undefined)?.stack }, true));
  window.addEventListener("unhandledrejection", (e) => note("ERROR unhandled", { error: e.reason instanceof Error ? e.reason : String(e.reason), stack: (e.reason as Error | undefined)?.stack }, true));
  sendSoon();
}
