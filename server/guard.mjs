// Limits for the endpoints that cost money (speech, voice, LLM, mandi): our own
// site only, daily caps per phone, per address and for the whole site, and a cap
// on how much audio one question may send. Plain module, no Node-only APIs, and
// storage is passed in, so the Cloudflare Worker can import the same code.

/** Calls a day. A busy shop answers a few hundred questions; each is 1–2 calls. */
export const DEFAULT_LIMITS = {
  stt: { device: 600, ip: 3000, site: 20000 },
  tts: { device: 600, ip: 3000, site: 20000 },
  llm: { device: 200, ip: 1000, site: 5000 },
  mandi: { device: 100, ip: 500, site: 5000 },
};

/** Override any cap with LIMIT_<KIND>_<SCOPE>, for example LIMIT_STT_DEVICE=800. */
export function limitsFrom(env = {}) {
  const out = {};
  for (const [kind, caps] of Object.entries(DEFAULT_LIMITS)) {
    out[kind] = {};
    for (const [scope, n] of Object.entries(caps)) {
      const set = Number(env[`LIMIT_${kind.toUpperCase()}_${scope.toUpperCase()}`]);
      out[kind][scope] = Number.isFinite(set) && set >= 0 ? set : n;
    }
  }
  return out;
}

/** Counts kept in memory: enough for one Node server. Old days are dropped. */
export function memoryCounts() {
  const m = new Map();
  return {
    get: async (key) => m.get(key) ?? 0,
    put: async (key, value) => {
      const day = key.slice(0, 10);
      for (const k of m.keys()) if (!k.startsWith(day)) m.delete(k);
      m.set(key, value);
    },
  };
}

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
const hostOf = (h) => String(h ?? "").split(",")[0].trim().toLowerCase();

/**
 * Is this call from our own page? Browsers always say where a call comes from;
 * a call with no Origin is not from another website (it may be a script, which
 * the daily caps deal with).
 */
export function sameSite({ origin, host, forwardedHost, fetchSite, allowed = [] }) {
  if (fetchSite === "cross-site") return false;
  if (!origin) return true;
  let o;
  try { o = new URL(origin); } catch { return false; }
  if (allowed.includes(o.origin)) return true;
  const hosts = [hostOf(host), hostOf(forwardedHost)].filter(Boolean);
  if (hosts.includes(o.host.toLowerCase())) return true;
  // Development: Vite on one localhost port, this server on another.
  return LOCAL.has(o.hostname) && hosts.some((h) => LOCAL.has(h.replace(/:\d+$/, "")));
}

/** The phone's own id, if it sent a sensible one. */
export function deviceOf(header) {
  const id = String(header ?? "");
  return /^[A-Za-z0-9-]{8,64}$/.test(id) ? id : null;
}

const DAY_MS = 86_400_000;

/**
 * check(kind, { ip, device }) counts one call, or refuses it once a cap is used up.
 * store: { get(key) -> number, put(key, number, ttlSeconds) }.
 */
export function createGuard({ store = memoryCounts(), limits = DEFAULT_LIMITS, now = Date.now } = {}) {
  return {
    async check(kind, { ip, device }) {
      const caps = limits[kind];
      if (!caps) return { ok: true };
      const t = now();
      const day = new Date(t).toISOString().slice(0, 10);
      const scopes = [["site", "all"], ["ip", ip || "unknown"]];
      if (device) scopes.push(["device", device]);
      const keys = scopes.map(([scope, who]) => [scope, `${day}:${kind}:${scope}:${who}`]);
      const counts = await Promise.all(keys.map(([, k]) => store.get(k)));
      const retryAfter = Math.max(60, Math.ceil((DAY_MS - (t % DAY_MS)) / 1000));
      for (let i = 0; i < keys.length; i++) {
        if ((Number(counts[i]) || 0) >= caps[keys[i][0]]) return { ok: false, scope: keys[i][0], retryAfter };
      }
      await Promise.all(keys.map(([, k], i) => store.put(k, (Number(counts[i]) || 0) + 1, 2 * 86_400)));
      return { ok: true };
    },
  };
}

/** Longest question we pay to hear. A real one takes 2–3 seconds. */
export const MAX_AUDIO_SECONDS = 20;
// Opus/AAC at the 24 kbit/s the app records is about 3 KB a second.
const MAX_COMPRESSED_BYTES = 160 * 1024;

const bytesOf = (base64) => Math.floor((base64.length * 3) / 4);

/** Null when the audio is fine; otherwise why it is refused. */
export function audioProblem(base64, mime) {
  if (typeof base64 !== "string" || !base64) return "no_audio";
  const bytes = bytesOf(base64);
  if (mime && mime !== "audio/wav") return bytes > MAX_COMPRESSED_BYTES ? "too_long" : null;
  let head;
  try { head = atob(base64.slice(0, 64)); } catch { return "bad_audio"; }
  if (head.slice(0, 4) !== "RIFF" || head.length < 32) return bytes > MAX_COMPRESSED_BYTES ? "too_long" : null;
  const byteRate = [28, 29, 30, 31].reduce((n, i, k) => n + head.charCodeAt(i) * 256 ** k, 0);
  if (!byteRate) return "bad_audio";
  return (bytes - 44) / byteRate > MAX_AUDIO_SECONDS ? "too_long" : null;
}
