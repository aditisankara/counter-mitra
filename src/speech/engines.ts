// Which cloud engines the backend has keys for. One request, shared by everyone
// who asks, and remembered between visits so the counter is ready to use before
// the network answers.

import { note } from "../diary/diary";

export interface Engines {
  sarvam?: { hasKey?: boolean };
  wispr?: { hasKey?: boolean };
  llm?: { configured?: boolean };
  tts?: { configured?: boolean };
}

const STORE_KEY = "engines";
const FRESH_MS = 60_000;
/** The last word from our server: false = it could not be reached at all. */
let reached: boolean | null = null;
/** The phone says "online" on Wi-Fi that has no internet, so go by what happened. */
export const looksOffline = () => reached === false;

// No credit, or the key is refused: asking again for every question only adds a wait.
const REST_MS = 5 * 60_000;
let restUntil = 0;
export const speechServiceResting = () => Date.now() < restUntil;

// Too many calls today (ours or Sarvam's own limit): the phone listens instead,
// quietly. Comes back when the server says, and at most an hour later.
const BUSY_MS = 2 * 60_000;
const BUSY_MAX_MS = 60 * 60_000;

/** `status`: what the speech service said, if it was asked. `retryAfter` in seconds. */
export function noteServer(answered: boolean, status = 0, retryAfter = 0): void {
  if (reached !== answered) note(answered ? "server reached" : "server NOT reached");
  reached = answered;
  if (status >= 401 && status <= 403) { restUntil = Date.now() + REST_MS; setRefused(true); }
  else if (status === 429) restUntil = Date.now() + Math.min(retryAfter > 0 ? retryAfter * 1000 : BUSY_MS, BUSY_MAX_MS);
  else if (status === 200) { restUntil = 0; setRefused(false); }
  changed();
}

/** "refused": it can be reached, but its last word was no (credit or key). */
export type SpeechState = "ok" | "offline" | "refused";
const REFUSED_KEY = "speech-refused";
// Remembered, so the label is right from the start and not only after a question.
let refused = (() => { try { return localStorage.getItem(REFUSED_KEY) === "1"; } catch { return false; } })();
function setRefused(yes: boolean): void {
  if (refused === yes) return;
  refused = yes;
  try { localStorage.setItem(REFUSED_KEY, yes ? "1" : "0"); } catch { /* storage off */ }
}
export const speechState = (): SpeechState =>
  (typeof navigator !== "undefined" && navigator.onLine === false) || looksOffline() ? "offline" : refused ? "refused" : "ok";

/** Seconds the server asked us to wait, if it said. */
export const retryAfterOf = (res: Response): number => Number(res.headers.get("retry-after")) || 0;

// The server counts calls that cost money per phone, so each phone sends one
// random id, kept between visits. It says nothing about the shop or the person.
const DEVICE_KEY = "device-id";
let device: string | null = null;
function deviceId(): string {
  if (device) return device;
  try { device = localStorage.getItem(DEVICE_KEY); } catch { /* storage off */ }
  if (!device || !/^[A-Za-z0-9-]{8,64}$/.test(device)) {
    device = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join("-");
    try { localStorage.setItem(DEVICE_KEY, device); } catch { /* storage off */ }
  }
  return device;
}

/** Headers for a call that costs money (speech, voice, LLM, mandi). */
export const paidHeaders = (): Record<string, string> => ({ "Content-Type": "application/json", "X-Counter-Device": deviceId() });

const watchers = new Set<() => void>();
const changed = () => watchers.forEach((w) => w());
export function watchSpeech(w: () => void): () => void {
  watchers.add(w);
  return () => { watchers.delete(w); };
}
if (typeof window !== "undefined") {
  window.addEventListener("online", () => { reached = null; changed(); });
  window.addEventListener("offline", changed);
}

let pending: { at: number; result: Promise<Engines | null> } | null = null;

/** Ask the backend (at most once a minute). Null when it cannot be reached. */
export function fetchEngines(baseUrl = ""): Promise<Engines | null> {
  if (pending && Date.now() - pending.at < FRESH_MS) return pending.result;
  const result = (async () => {
    const t = performance.now();
    try {
      const res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(8000) });
      noteServer(true);
      note("api health", { status: res.status, ms: performance.now() - t });
      if (!res.ok) return null;
      const engines = ((await res.json()) as { engines?: Engines }).engines ?? {};
      try { localStorage.setItem(STORE_KEY, JSON.stringify(engines)); } catch { /* storage off */ }
      return engines;
    } catch (e) {
      note("api health FAILED", { error: e, ms: performance.now() - t });
      noteServer(false);
      return null;
    }
  })();
  pending = { at: Date.now(), result };
  // A failure should not stick for a minute.
  void result.then((r) => { if (!r) pending = null; });
  return result;
}

/** What the backend said last time, or null on a first visit. */
export function rememberedEngines(): Engines | null {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as Engines | null;
  } catch {
    return null;
  }
}
