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

const PORT = Number(process.env.PORT || 8787);
const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST_DIR = resolve(__dirname, "..", "dist");

const SARVAM_KEY = process.env.SARVAM_API_KEY || "";
const SARVAM_URL =
  process.env.SARVAM_STT_URL || "https://api.sarvam.ai/speech-to-text";
const SARVAM_MODEL = process.env.SARVAM_MODEL || "saaras:v4";

const WISPR_KEY = process.env.WISPRFLOW_API_KEY || "";
const WISPR_URL =
  process.env.WISPRFLOW_REST_URL ||
  "https://platform-api.wisprflow.ai/api/v1/dash/api";

const app = express();
app.use(cors());
app.use(express.json({ limit: "40mb" })); // base64 WAV

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    engines: {
      sarvam: { hasKey: Boolean(SARVAM_KEY), model: SARVAM_MODEL },
      wispr: { hasKey: Boolean(WISPR_KEY) },
    },
  });
});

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
  const { audio, language, mode } = req.body || {};
  if (!audio || typeof audio !== "string") {
    return res
      .status(400)
      .json({ error: "no_audio", message: "Missing base64 `audio` field." });
  }

  try {
    const wav = Buffer.from(audio, "base64");
    const form = new FormData();
    form.append("file", new Blob([wav], { type: "audio/wav" }), "audio.wav");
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
});
