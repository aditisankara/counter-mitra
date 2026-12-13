// Which cloud engines the backend has keys for. One request, shared by everyone
// who asks, and remembered between visits so the counter is ready to use before
// the network answers.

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

/** `status`: what the speech service said, if it was asked. */
export function noteServer(answered: boolean, status = 0): void {
  reached = answered;
  if (status >= 401 && status <= 403) restUntil = Date.now() + REST_MS;
  else if (status === 200) restUntil = 0;
}
if (typeof window !== "undefined") window.addEventListener("online", () => { reached = null; });

let pending: { at: number; result: Promise<Engines | null> } | null = null;

/** Ask the backend (at most once a minute). Null when it cannot be reached. */
export function fetchEngines(baseUrl = ""): Promise<Engines | null> {
  if (pending && Date.now() - pending.at < FRESH_MS) return pending.result;
  const result = (async () => {
    try {
      const res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(8000) });
      noteServer(true);
      if (!res.ok) return null;
      const engines = ((await res.json()) as { engines?: Engines }).engines ?? {};
      try { localStorage.setItem(STORE_KEY, JSON.stringify(engines)); } catch { /* storage off */ }
      return engines;
    } catch {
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
