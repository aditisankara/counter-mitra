// Backend proxy for cloud speech-to-text. Its only job is to hold API keys
// server-side and forward audio to the chosen engine. The browser never sees a key.
//
// Supported engines:
//   - Sarvam (primary): POST /api/sarvam   -> https://api.sarvam.ai/speech-to-text
//   - Wispr  (optional): POST /api/wispr    -> Wispr Flow REST (needs enterprise access)
//
// Run: `npm run server` (reads .env). Health: GET /api/health.

import "dotenv/config";
import express from "express";
import cors from "cors";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { authenticateShopKey, createCatalogueRouter, hashShopKey, provisionDemoShops } from "./catalogue.mjs";
import { connectDatabase } from "./database.mjs";
import { createAlerts } from "./alerts/core.mjs";
import { createDiary } from "./diary.mjs";
import { diaryFile } from "./diaryFile.mjs";
import { fetchFeed } from "./alerts/feed.mjs";
import { fileStore } from "./alerts/fileStore.mjs";
import { whatsappFrom } from "./alerts/whatsapp.mjs";
import { createOwnerAssistant } from "./ownerAssistant.mjs";
import { issueDemoSession, verifyDemoSession } from "./demoLogin.mjs";

const PORT = Number(process.env.PORT || 8787);
const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST_DIR = resolve(__dirname, "..", "dist");
const DATABASE_URL = process.env.DATABASE_URL || "";
const sql = await connectDatabase({
  url: DATABASE_URL,
  migrationsDir: resolve(__dirname, "migrations"),
});
const demoShopCount = sql
  ? await provisionDemoShops(sql, process.env.DEMO_SHOP_KEYS || "")
  : 0;

const SARVAM_KEY = process.env.SARVAM_API_KEY || "";
const SARVAM_URL =
  process.env.SARVAM_STT_URL || "https://api.sarvam.ai/speech-to-text";
const SARVAM_MODEL = process.env.SARVAM_MODEL || "saaras:v4";

const WISPR_KEY = process.env.WISPRFLOW_API_KEY || "";
const WISPR_URL =
  process.env.WISPRFLOW_REST_URL ||
  "https://platform-api.wisprflow.ai/api/v1/dash/api";

// Optional OpenAI-compatible model. The counter uses it only as an item resolver.
// Owner mode can additionally use typed tools when explicitly enabled in the
// environment and explicitly opted into on the device. Neither path executes a
// model-supplied write directly.
const LLM_URL = process.env.LLM_BASE_URL || "";
const LLM_KEY = process.env.LLM_API_KEY || "";
const LLM_MODEL = process.env.LLM_MODEL || "gpt-4o-mini";
const LLM_ON = Boolean(LLM_URL && LLM_KEY);
const OWNER_ASSISTANT_ON = LLM_ON && /^(1|true|yes|on)$/i.test(process.env.OWNER_ASSISTANT_ENABLED || "");
const OWNER_LLM_TIMEOUT_MS = Math.max(1_000, Math.min(30_000, Number(process.env.OWNER_LLM_TIMEOUT_MS || 8_000)));
const OWNER_LLM_LOG_LEVEL = /^(debug|info|warn|error)$/i.test(process.env.OWNER_LLM_LOG_LEVEL || "")
  ? process.env.OWNER_LLM_LOG_LEVEL.toLowerCase()
  : "info";
const OWNER_ASSISTANT_TOKEN = process.env.OWNER_ASSISTANT_TOKEN || "";
const DEMO_LOGIN_SHOP_KEY = process.env.DEMO_LOGIN_SHOP_KEY || "";
const ownerAssistant = createOwnerAssistant({
  baseUrl: LLM_URL,
  apiKey: LLM_KEY,
  model: LLM_MODEL,
  enabled: OWNER_ASSISTANT_ON,
  timeoutMs: OWNER_LLM_TIMEOUT_MS,
  logLevel: OWNER_LLM_LOG_LEVEL,
});

// Mandi (APMC) wholesale prices from data.gov.in (Agmarknet). Used ONLY to
// suggest the owner review a retail price when the wholesale source moves — never
// to set a price. OFF unless a key is set; the app no-ops gracefully without one.
const MANDI_KEY = process.env.DATA_GOV_API_KEY || "";
const MANDI_RESOURCE =
  process.env.DATA_GOV_RESOURCE_ID || "9ef84268-d588-465a-a308-a864a43d0070";
const MANDI_BASE = process.env.DATA_GOV_BASE_URL || "https://api.data.gov.in/resource";
const MANDI_ON = Boolean(MANDI_KEY);
const MANDI = { key: MANDI_KEY, base: MANDI_BASE, resource: MANDI_RESOURCE };

// Price alerts: phone notifications and WhatsApp when a mandi rate rises.
const WHATSAPP = whatsappFrom(process.env);
const alerts = createAlerts({
  store: fileStore(process.env.ALERTS_FILE || resolve(__dirname, "..", "data", "alerts.json")),
  fetchFeed: MANDI_ON ? (state) => fetchFeed(MANDI, state) : null,
  whatsapp: WHATSAPP,
  contact: process.env.ALERTS_CONTACT || "https://github.com/aditisankara/counter-mitra",
});

const diary = createDiary({ store: diaryFile(process.env.DIARY_FILE || resolve(__dirname, "..", "data", "diary.jsonl")) });
void diary.prune();

const app = express();
app.use(cors());
app.use("/api/demo/login", express.json({ limit: "8kb" }));
// Owner requests are tiny. Parse them with a narrow limit before the larger
// audio-friendly parser, which remains available to speech endpoints.
app.use("/api/owner", express.json({ limit: "32kb" }));
app.use(express.json({ limit: "40mb" })); // base64 WAV
app.use((req, _res, next) => {
  const session = verifyDemoSession(DEMO_LOGIN_SHOP_KEY, req.get("X-Demo-Session"));
  if (session) { req.demoShopKey = DEMO_LOGIN_SHOP_KEY; req.demoUsername = session.username; }
  next();
});
app.use("/api/v1", (req, res, next) => {
  const started = Date.now();
  res.on("finish", () => console.log(JSON.stringify({
    time: new Date().toISOString(),
    component: "catalogue-api",
    method: req.method,
    path: req.originalUrl,
    status: res.statusCode,
    elapsedMs: Date.now() - started,
    authenticated: Boolean(req.demoShopKey || req.get("X-Shop-Key")),
  })));
  next();
});
app.use("/api/v1", createCatalogueRouter({ sql }));

const demoLoginRate = new Map();
app.post("/api/demo/login", async (req, res) => {
  try {
    const origin = req.get("Origin");
    if (origin) {
      let expected;
      try { expected = new URL(`${req.protocol}://${req.get("host")}`).origin; } catch { expected = ""; }
      if (origin !== expected) return res.status(403).json({ error: "cross_origin_blocked" });
    }
    const bucket = `${req.ip}:${Math.floor(Date.now() / 60_000)}`;
    const used = (demoLoginRate.get(bucket) ?? 0) + 1;
    demoLoginRate.set(bucket, used);
    if (used > 30) return res.status(429).json({ error: "rate_limited", message: "Too many login attempts. Please wait a minute." });
    const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!username || username.length > 80 || !password || password.length > 200) return res.status(400).json({ error: "invalid_demo_login", message: "Enter a username and password." });
    if (!DEMO_LOGIN_SHOP_KEY) return res.status(503).json({ error: "demo_login_unavailable", message: "Demo login is not configured." });
    const shop = sql ? await authenticateShopKey(sql, DEMO_LOGIN_SHOP_KEY) : { slug: "local" };
    if (!shop) return res.status(503).json({ error: "demo_shop_unavailable", message: "The configured demo shop key is invalid." });
    return res.json({ ok: true, username, sessionToken: issueDemoSession(DEMO_LOGIN_SHOP_KEY, username) });
  } catch (error) {
    console.error("[counter-mitra] demo login failed", error);
    return res.status(500).json({ error: "demo_login_failed", message: "Could not connect the demo shop." });
  }
});

const ownerRate = new Map();
async function protectOwnerAssistant(req, res, next) {
  try {
    const origin = req.get("Origin");
    if (origin) {
      let expected;
      try { expected = new URL(`${req.protocol}://${req.get("host")}`).origin; } catch { expected = ""; }
      if (origin !== expected) return res.status(403).json({ error: "cross_origin_blocked", message: "Owner assistance is same-origin only." });
    }
    const presentedKey = req.demoShopKey || req.get("X-Shop-Key") || "";
    const credentialBucket = presentedKey ? hashShopKey(presentedKey).slice(0, 16) : "anonymous";
    const bucket = `${req.ip}:${credentialBucket}:${Math.floor(Date.now() / 60_000)}`;
    const used = (ownerRate.get(bucket) ?? 0) + 1;
    ownerRate.set(bucket, used);
    if (ownerRate.size > 2_000) {
      const currentMinute = Math.floor(Date.now() / 60_000);
      for (const key of ownerRate.keys()) if (!key.endsWith(`:${currentMinute}`)) ownerRate.delete(key);
    }
    if (used > 20) return res.status(429).json({ error: "rate_limited", message: "Too many Smart help requests. Please wait a minute." });

    const key = presentedKey;
    const shop = sql ? await authenticateShopKey(sql, key) : null;
    const localTokenOk = !sql && OWNER_ASSISTANT_TOKEN && key === OWNER_ASSISTANT_TOKEN;
    const demoSessionOk = !sql && Boolean(req.demoShopKey) && key === DEMO_LOGIN_SHOP_KEY;
    if (!shop && !localTokenOk && !demoSessionOk) return res.status(401).json({ error: "owner_auth_required", message: "A valid shop key is required for Smart help." });
    req.shop = shop ?? { id: "local", slug: "local", name: "local" };
    next();
  } catch (error) {
    next(error);
  }
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    database: {
      configured: Boolean(sql),
      demoShops: demoShopCount,
    },
    engines: {
      sarvam: { hasKey: Boolean(SARVAM_KEY), model: SARVAM_MODEL },
      wispr: { hasKey: Boolean(WISPR_KEY) },
      llm: { configured: LLM_ON, model: LLM_ON ? LLM_MODEL : null },
      ownerAssistant: { configured: ownerAssistant.configured, model: ownerAssistant.configured ? LLM_MODEL : null },
      tts: { configured: Boolean(SARVAM_KEY) },
      mandi: { configured: MANDI_ON },
      whatsapp: { configured: Boolean(WHATSAPP) },
    },
  });
});

/**
 * POST /api/mandi  — daily wholesale (APMC/mandi) prices for the owner's area.
 * body: { state, district? }
 * resp: {
 *   date,
 *   records: [{ commodity, modalPrice }],              // averaged per commodity (the nudge)
 *   markets: [{ market, district, commodity, modal, min, max, date }]  // per-market rows
 * }
 * Prices are ₹/quintal. `records` is kept for the existing price-review nudge;
 * `markets` is the raw-ish per-market detail the owner features (bargaining number,
 * cheapest mandi, buy-timing history) need — the averaging throws it away.
 * The browser never sees the data.gov.in key. Returns 503 (no_key) when unset so
 * the app can silently skip the mandi features.
 */
app.post("/api/mandi", async (req, res) => {
  if (!MANDI_ON) {
    return res.status(503).json({
      error: "no_key",
      message:
        "Backend has no DATA_GOV_API_KEY. Get a free key at data.gov.in (My Account → Generate API Key) and add it to .env.",
    });
  }
  const { state, district } = req.body || {};
  if (!state || typeof state !== "string") {
    return res.status(400).json({ error: "bad_request", message: "Need `state`." });
  }

  try {
    return res.json(await fetchFeed(MANDI, state, typeof district === "string" ? district : ""));
  } catch (err) {
    const late = err?.name === "AbortError" || err?.name === "TimeoutError";
    return res.status(late ? 504 : err?.status ?? 502).json({
      error: late ? "timeout" : err?.status ? "mandi_error" : "proxy_error",
      message: String(err?.message ?? err),
    });
  }
});

/** The app's diary of what it did, for tracing problems (server/diary.mjs). */
app.post("/api/diary", async (req, res) => {
  try {
    const { status, body } = await diary.handle(req.body, Number(req.get("content-length")) || 0);
    res.status(status).json(body);
  } catch {
    res.status(500).json({ error: "diary_error" });
  }
});

/** Price alerts (server/alerts/core.mjs). GET key, POST sync | status | test | off. */
app.all("/api/alerts/:action", async (req, res) => {
  try {
    const { status, body } = await alerts.handle(req.params.action, req.body);
    res.status(status).json(body);
  } catch {
    res.status(500).json({ error: "alerts_error" });
  }
});

/**
 * The model may select one typed owner tool, but it never executes tools. The
 * browser validates the call again and runs it against local IndexedDB. Both
 * routes require an explicit per-device owner opt-in (`consent: true`).
 */
app.post("/api/owner/plan", protectOwnerAssistant, async (req, res) => {
  try {
    return res.json(await ownerAssistant.plan(req.body));
  } catch (error) {
    return res.status(error?.status ?? 502).json({
      error: "owner_llm_error",
      message: error?.status === 403
        ? "Turn on smart assistance in Owner mode before sending a request."
        : error?.status === 400
          ? "Please say that request again."
          : "The smart assistant is temporarily unavailable; local commands still work.",
    });
  }
});

app.post("/api/owner/respond", protectOwnerAssistant, async (req, res) => {
  try {
    return res.json(await ownerAssistant.respond(req.body));
  } catch (error) {
    return res.status(error?.status ?? 502).json({
      error: "owner_llm_error",
      message: error?.status === 403
        ? "Turn on smart assistance in Owner mode before sending a request."
        : "I could not phrase that answer online, so the local explanation is being used.",
    });
  }
});

/**
 * POST /api/resolve  (optional LLM fallback — only hit when the deterministic
 * parser returns "unknown").
 * body: { transcript, items: [{ id, name, aliases }] }
 * resp: { itemId: number|null, confidence: 0..1 }
 * The model maps the request to ONE existing item id or null. It never returns a
 * price and never invents an item.
 */
app.post("/api/resolve", async (req, res) => {
  if (!LLM_ON) {
    return res.status(503).json({ error: "no_llm", message: "LLM fallback not configured." });
  }
  const { transcript, items } = req.body || {};
  if (!transcript || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "bad_request", message: "Need transcript + items." });
  }

  const list = items
    .slice(0, 300)
    .map((it) => {
      const al = Array.isArray(it.aliases) ? it.aliases.slice(0, 6).join(", ") : "";
      return `${it.id}: ${it.name}${al ? ` (${al})` : ""}`;
    })
    .join("\n");

  const system =
    "You match a customer's spoken grocery request to exactly ONE item from the " +
    "shop's fixed list, or none. The request may be in any Indian language or " +
    "romanised script. Reply with ONLY compact JSON and nothing else: " +
    '{"itemId": <number from the list, or null>, "confidence": <0..1>}. ' +
    "Use null when nothing clearly matches. Never invent items. Never output a price.";
  const user = `Shop items:\n${list}\n\nRequest: "${String(transcript).slice(0, 200)}"\nJSON:`;

  try {
    const r = await fetch(`${LLM_URL.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${LLM_KEY}` },
      body: JSON.stringify({
        model: LLM_MODEL,
        temperature: 0,
        max_tokens: 40,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    if (!r.ok) {
      const t = await r.text().catch(() => "");
      return res.status(502).json({ error: "llm_error", message: t.slice(0, 300) });
    }
    const data = await r.json();
    const text = data.choices?.[0]?.message?.content ?? "";
    const parsed = parseLlmJson(text);
    // Only return an id that is actually in the list.
    const valid = parsed && parsed.itemId != null && items.some((it) => it.id === parsed.itemId);
    return res.json(valid ? parsed : { itemId: null, confidence: 0 });
  } catch (err) {
    return res.status(502).json({ error: "proxy_error", message: String(err?.message ?? err) });
  }
});

function parseLlmJson(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const o = JSON.parse(m[0]);
    const id = o.itemId == null ? null : Number(o.itemId);
    const c = Number(o.confidence);
    return {
      itemId: Number.isFinite(id) ? id : null,
      confidence: Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : 0,
    };
  } catch {
    return null;
  }
}

/**
 * POST /api/sarvam
 * body: { audio: base64 16kHz WAV, language?: "hi-IN"|"unknown", mode?: string }
 * resp: { text, detectedLanguage, languageProbability, requestId, elapsedMs }
 */
app.post("/api/sarvam", async (req, res) => {
  if (!SARVAM_KEY) {
    return res.status(503).json({
      error: "no_api_key",
      message:
        "Backend has no SARVAM_API_KEY. Copy .env.example to .env and add your key.",
    });
  }
  const { audio, mime, language, mode } = req.body || {};
  if (!audio || typeof audio !== "string") {
    return res
      .status(400)
      .json({ error: "no_audio", message: "Missing base64 `audio` field." });
  }

  try {
    const wav = Buffer.from(audio, "base64");
    const form = new FormData();
    const type = Object.hasOwn(AUDIO_EXT, mime ?? "") ? mime : "audio/wav";
    form.append("file", new Blob([wav], { type }), `audio.${AUDIO_EXT[type]}`);
    form.append("model", SARVAM_MODEL);
    form.append("language_code", language || "unknown");
    if (mode) form.append("mode", mode);

    const started = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    const sarvam = await fetch(SARVAM_URL, {
      method: "POST",
      headers: { "api-subscription-key": SARVAM_KEY },
      body: form,
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));
    const elapsedMs = Date.now() - started;

    if (!sarvam.ok) {
      const detail = await sarvam.text().catch(() => "");
      return res.status(sarvam.status).json({
        error: "sarvam_error",
        status: sarvam.status,
        message: detail.slice(0, 500),
        elapsedMs,
      });
    }

    const data = await sarvam.json();
    return res.json({
      text: data.transcript ?? "",
      detectedLanguage: data.language_code ?? null,
      languageProbability: data.language_probability ?? null,
      requestId: data.request_id ?? null,
      elapsedMs,
    });
  } catch (err) {
    const aborted = err && err.name === "AbortError";
    return res.status(aborted ? 504 : 502).json({
      error: aborted ? "timeout" : "proxy_error",
      message: String(err && err.message ? err.message : err),
    });
  }
});

// Recording formats browsers produce, and the file name each needs.
const AUDIO_EXT = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/wav": "wav" };

const TTS_LANGS = new Set([
  "bn-IN", "en-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN",
]);

/**
 * POST /api/tts  — Sarvam text-to-speech (spoken reply in a real regional voice).
 * body: { text, language }  resp: { audio: base64 wav }
 */
app.post("/api/tts", async (req, res) => {
  if (!SARVAM_KEY) {
    return res.status(503).json({ error: "no_api_key", message: "No SARVAM_API_KEY." });
  }
  const { text, language } = req.body || {};
  if (!text || typeof text !== "string") {
    return res.status(400).json({ error: "no_text", message: "Missing `text`." });
  }
  const language_code = TTS_LANGS.has(language) ? language : "en-IN";
  try {
    const sarvam = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-subscription-key": SARVAM_KEY },
      body: JSON.stringify({
        text: text.slice(0, 500),
        language_code,
        model: process.env.SARVAM_TTS_MODEL || "bulbul:v3",
        speech_sample_rate: 22050,
        enable_preprocessing: true,
        output_audio_codec: "mp3", // under half the WAV
      }),
    });
    if (!sarvam.ok) {
      const detail = await sarvam.text().catch(() => "");
      return res.status(sarvam.status).json({ error: "tts_error", message: detail.slice(0, 400) });
    }
    const data = await sarvam.json();
    const audio = Array.isArray(data.audios) ? data.audios.join("") : null;
    if (!audio) return res.status(502).json({ error: "no_audio", message: "No audio returned." });
    // "UklGR" is base64 for "RIFF": say wav if the codec option was ignored.
    return res.json({ audio, format: audio.startsWith("UklGR") ? "wav" : "mp3", language: language_code });
  } catch (err) {
    return res.status(502).json({ error: "proxy_error", message: String(err?.message ?? err) });
  }
});

/**
 * POST /api/wispr  (optional; only if enterprise Wispr API access is granted)
 * body: { audio: base64 16kHz WAV, languages?: string[] }
 */
app.post("/api/wispr", async (req, res) => {
  if (!WISPR_KEY) {
    return res
      .status(503)
      .json({ error: "no_api_key", message: "Backend has no WISPRFLOW_API_KEY." });
  }
  const { audio, languages } = req.body || {};
  if (!audio || typeof audio !== "string") {
    return res.status(400).json({ error: "no_audio", message: "Missing `audio`." });
  }
  const payload = {
    audio,
    ...(Array.isArray(languages) && languages.length ? { language: languages } : {}),
    context: { app: { type: "other", name: "counter-mitra" } },
  };
  try {
    const started = Date.now();
    const wispr = await fetch(WISPR_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${WISPR_KEY}`,
      },
      body: JSON.stringify(payload),
    });
    const elapsedMs = Date.now() - started;
    if (!wispr.ok) {
      const detail = await wispr.text().catch(() => "");
      return res
        .status(wispr.status)
        .json({ error: "wispr_error", message: detail.slice(0, 500), elapsedMs });
    }
    const data = await wispr.json();
    return res.json({
      text: data.text ?? "",
      detectedLanguage: data.detected_language ?? null,
      totalTimeMs: data.total_time ?? null,
      elapsedMs,
    });
  } catch (err) {
    return res
      .status(502)
      .json({ error: "proxy_error", message: String(err?.message ?? err) });
  }
});

// In production (Docker) the same server serves the built web app, so the app
// and its /api/* proxy share one origin and one port — no secret keys needed to
// boot. In dev, Vite serves the app and proxies /api here instead.
if (existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  // SPA fallback for any non-API route (the app uses hash routing).
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.sendFile(resolve(DIST_DIR, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(`[counter-mitra] server on http://localhost:${PORT}`);
  console.log(
    existsSync(DIST_DIR)
      ? "[counter-mitra] serving built app from dist/"
      : "[counter-mitra] no dist/ — API only (run `npm run build`, or use Vite dev)",
  );
  console.log(
    `[counter-mitra] Sarvam ${SARVAM_KEY ? "key loaded" : "NO KEY (503)"} · model ${SARVAM_MODEL}`,
  );
  console.log(
    `[counter-mitra] Wispr ${WISPR_KEY ? "key loaded" : "no key (optional)"}`,
  );
  console.log(
    `[counter-mitra] LLM fallback ${LLM_ON ? `ON (${LLM_MODEL})` : "off (optional)"}`,
  );
  console.log(
    `[counter-mitra] Owner smart assistance ${ownerAssistant.configured ? `ON (${LLM_MODEL}, ${OWNER_LLM_LOG_LEVEL} logs)` : "off (set OWNER_ASSISTANT_ENABLED=true)"}`,
  );
  console.log(
    `[counter-mitra] Mandi prices ${MANDI_ON ? "key loaded" : "no key (optional)"}`,
  );
  console.log(
    `[counter-mitra] PostgreSQL ${sql ? `ready · ${demoShopCount} demo shop(s)` : "not configured (local-only mode)"}`,
  );
});

// Mandis report through the day, so look once each evening (19:00 in India).
let lastRun = "";
setInterval(() => {
  const india = new Date(Date.now() + 5.5 * 3600_000).toISOString();
  const day = india.slice(0, 10);
  if (!MANDI_ON || day === lastRun || Number(india.slice(11, 13)) < 19) return;
  lastRun = day;
  void diary.prune();
  alerts.run().then((r) => console.log("[counter-mitra] price alerts", r), () => console.log("[counter-mitra] price alerts failed"));
}, 10 * 60_000).unref();
