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
let pending: { at: number; result: Promise<Engines | null> } | null = null;

/** Ask the backend (at most once a minute). Null when it cannot be reached. */
export function fetchEngines(baseUrl = ""): Promise<Engines | null> {
  if (pending && Date.now() - pending.at < FRESH_MS) return pending.result;
  const result = (async () => {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (!res.ok) return null;
      const engines = ((await res.json()) as { engines?: Engines }).engines ?? {};
      try { localStorage.setItem(STORE_KEY, JSON.stringify(engines)); } catch { /* storage off */ }
      return engines;
    } catch {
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
