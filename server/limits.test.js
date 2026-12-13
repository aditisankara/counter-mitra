// The paid endpoints, end to end: the real server, a fake speech service, and a
// preload that refuses any call outside this machine.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL_ONLY = `data:text/javascript,${encodeURIComponent(`
  const real = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return Promise.reject(new Error("test: no outside network"));
    return real(input, init);
  };
`)}`;

let fake, server, base, upstreamCalls = 0;

const port = () => 20000 + Math.floor(Math.random() * 20000);
const listen = (s, p) => new Promise((ok) => s.listen(p, "127.0.0.1", ok));

beforeAll(async () => {
  fake = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      upstreamCalls++;
      res.setHeader("content-type", "application/json");
      res.end(req.url.includes("text-to-speech") ? JSON.stringify({ audios: ["SUQz"] }) : JSON.stringify({ transcript: "sugar" }));
    });
  });
  const fakePort = port();
  await listen(fake, fakePort);
  const p = port();
  base = `http://127.0.0.1:${p}`;
  server = spawn(process.execPath, ["--import", LOCAL_ONLY, "server/index.mjs"], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH, PORT: String(p), NODE_ENV: "production",
      SARVAM_API_KEY: "test-only", ALERTS_FILE: resolve(ROOT, "node_modules", ".cache", `alerts-test-${p}.json`),
      SARVAM_STT_URL: `http://127.0.0.1:${fakePort}/speech-to-text`,
      SARVAM_TTS_URL: `http://127.0.0.1:${fakePort}/text-to-speech`,
      LIMIT_STT_DEVICE: "5", LIMIT_STT_IP: "8", LIMIT_STT_SITE: "50",
    },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}, 20_000);

afterAll(() => { server?.kill(); fake?.close(); });

const ask = (headers = {}, body = { audio: "UklGRiQAAABXQVZF", mime: "audio/wav" }) =>
  fetch(`${base}/api/sarvam`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

describe("paid endpoints", () => {
  it("refuse calls from another website, and send no CORS permission", async () => {
    const before = upstreamCalls;
    const res = await ask({ origin: "https://evil.example", "x-counter-device": "dev-evil-0001" });
    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(upstreamCalls).toBe(before);
  });

  it("refuse a big body with 413 as JSON", async () => {
    const res = await ask({}, { audio: "A".repeat(2 * 1024 * 1024), mime: "audio/wav" });
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("too_big");
  });

  it("refuse a recording longer than 20 seconds with 413, before paying for it", async () => {
    const before = upstreamCalls;
    const seconds = 25, rate = 16000; // compact WAV: 8-bit mu-law, 16 kHz
    const head = Buffer.alloc(44);
    head.write("RIFF", 0); head.writeUInt32LE(36 + seconds * rate, 4); head.write("WAVEfmt ", 8);
    head.writeUInt32LE(16, 16); head.writeUInt16LE(7, 20); head.writeUInt16LE(1, 22);
    head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate, 28); head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34);
    head.write("data", 36); head.writeUInt32LE(seconds * rate, 40);
    const audio = Buffer.concat([head, Buffer.alloc(seconds * rate, 0xff)]).toString("base64");
    const res = await ask({ "x-counter-device": "dev-long-0001" }, { audio, mime: "audio/wav" });
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("too_long");
    expect(upstreamCalls).toBe(before);
  });

  it("let the app's own page through", async () => {
    const res = await ask({ origin: base, "x-counter-device": "dev-own-00001" });
    expect(res.status).toBe(200);
    expect((await res.json()).text).toBe("sugar");
  });

  it("refuse a flood from one phone with 429 and a Retry-After, without calling the speech service", async () => {
    const codes = [];
    for (let i = 0; i < 8; i++) codes.push((await ask({ "x-counter-device": "dev-flood-0001" })).status);
    expect(codes.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(codes.slice(5)).toEqual([429, 429, 429]);
    const res = await ask({ "x-counter-device": "dev-flood-0001" });
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await res.json()).error).toBe("too_many");
  });

  it("cap one address even when the device id keeps changing", async () => {
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await ask({ "x-counter-device": `dev-rotate-${i}000` })).status);
    expect(codes).toContain(429); // 8 per address: 6 used above, so the 3rd here is refused
  });

  it("answer broken JSON with a short JSON error, not a stack trace", async () => {
    const res = await fetch(`${base}/api/tts`, { method: "POST", headers: { "content-type": "application/json" }, body: "{bad" });
    expect(res.status).toBe(400);
    expect(await res.text()).not.toMatch(/at |node_modules|\/server\//);
  });
});
