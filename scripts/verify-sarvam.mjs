// Minimal Sarvam key check — one chat call, no SDK, reads the key from .env.
// Run:  node scripts/verify-sarvam.mjs
// (The app itself uses Sarvam for speech-to-text via server/index.mjs; this
//  script just proves your key works, using the chat endpoint for a simple
//  text-in/text-out call.)

import "dotenv/config";

const key = process.env.SARVAM_API_KEY;
if (!key) {
  console.error("No SARVAM_API_KEY found. Add it to .env (the key is never printed or committed).");
  process.exit(1);
}

const url = "https://api.sarvam.ai/v2/chat/completions";

try {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Sarvam's own header, plus Bearer for OpenAI-compatible tooling.
      "api-subscription-key": key,
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: process.env.LLM_MODEL || "sarvam-105b",
      messages: [{ role: "user", content: "Reply with exactly: Sarvam is working." }],
      max_tokens: 20,
      temperature: 0,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`❌ HTTP ${res.status}\n${body.slice(0, 600)}`);
    process.exit(1);
  }

  const data = await res.json();
  const reply = data.choices?.[0]?.message?.content;
  console.log("✅ Sarvam responded:", reply ?? JSON.stringify(data).slice(0, 400));
} catch (err) {
  console.error("❌ Request failed:", String(err?.message ?? err));
  process.exit(1);
}
