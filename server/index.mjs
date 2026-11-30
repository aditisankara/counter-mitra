// Minimal backend proxy for Wispr Flow.
// Its ONLY job is to hold WISPRFLOW_API_KEY server-side and forward audio to
// Wispr's REST transcription endpoint. The browser never sees the key.
//
// Run: `npm run server` (reads .env). Health: GET /api/health.

import "dotenv/config";
import express from "express";
import cors from "cors";

const PORT = Number(process.env.PORT || 8787);
const API_KEY = process.env.WISPRFLOW_API_KEY || "";
const WISPR_URL =
  process.env.WISPRFLOW_REST_URL ||
  "https://platform-api.wisprflow.ai/api/v1/dash/api";

const app = express();
app.use(cors());
// Audio is base64 WAV; allow a generous body (Wispr caps at 25MB of audio).
app.use(express.json({ limit: "40mb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    hasKey: Boolean(API_KEY),
    endpoint: WISPR_URL,
  });
});

/**
 * POST /api/transcribe
 * body: { audio: base64 16kHz mono WAV, languages?: string[] }
 * resp: { text, detectedLanguage, totalTimeMs }
 */
app.post("/api/transcribe", async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({
      error: "no_api_key",
      message:
        "Backend has no WISPRFLOW_API_KEY. Copy .env.example to .env and add your key.",
    });
  }

  const { audio, languages } = req.body || {};
  if (!audio || typeof audio !== "string") {
    return res
      .status(400)
      .json({ error: "no_audio", message: "Missing base64 `audio` field." });
  }

  const payload = {
    audio,
    // Single entry forces a language; omit for autodetect (per Wispr docs).
    ...(Array.isArray(languages) && languages.length
      ? { language: languages }
      : {}),
    context: { app: { type: "other", name: "counter-mitra" } },
  };

  try {
    const started = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    const wispr = await fetch(WISPR_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    const elapsed = Date.now() - started;

    if (!wispr.ok) {
      const detail = await wispr.text().catch(() => "");
      return res.status(wispr.status).json({
        error: "wispr_error",
        status: wispr.status,
        message: detail.slice(0, 500),
        elapsedMs: elapsed,
      });
    }

    const data = await wispr.json();
    return res.json({
      text: data.text ?? "",
      detectedLanguage: data.detected_language ?? null,
      totalTimeMs: data.total_time ?? null,
      proxyElapsedMs: elapsed,
    });
  } catch (err) {
    const aborted = err && err.name === "AbortError";
    return res.status(aborted ? 504 : 502).json({
      error: aborted ? "timeout" : "proxy_error",
      message: String(err && err.message ? err.message : err),
    });
  }
});

app.listen(PORT, () => {
  console.log(`[counter-mitra] proxy on http://localhost:${PORT}`);
  console.log(`[counter-mitra] Wispr endpoint: ${WISPR_URL}`);
  console.log(
    API_KEY
      ? "[counter-mitra] WISPRFLOW_API_KEY loaded."
      : "[counter-mitra] WARNING: no WISPRFLOW_API_KEY — transcription will 503.",
  );
});
