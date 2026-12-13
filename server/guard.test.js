import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS, audioProblem, createGuard, deviceOf, limitsFrom, sameSite } from "./guard.mjs";

describe("guard", () => {
  it("never stops a busy shop: 250 questions, two calls each, plus a spoken reply each", async () => {
    const g = createGuard({ now: () => Date.parse("2026-12-01T10:00:00Z") });
    for (let i = 0; i < 500; i++) expect((await g.check("stt", { ip: "1.2.3.4", device: "shop-phone-1" })).ok).toBe(true);
    for (let i = 0; i < 250; i++) expect((await g.check("tts", { ip: "1.2.3.4", device: "shop-phone-1" })).ok).toBe(true);
  });

  it("refuses past the phone's cap until the next day", async () => {
    let t = Date.parse("2026-12-01T23:00:00Z");
    const g = createGuard({ now: () => t, limits: { stt: { device: 3, ip: 100, site: 100 } } });
    for (let i = 0; i < 3; i++) expect((await g.check("stt", { ip: "a", device: "phone-0001" })).ok).toBe(true);
    const no = await g.check("stt", { ip: "a", device: "phone-0001" });
    expect(no).toMatchObject({ ok: false, scope: "device" });
    expect(no.retryAfter).toBe(3600);
    expect((await g.check("stt", { ip: "a", device: "phone-0002" })).ok).toBe(true); // another phone
    t += 2 * 3600_000;
    expect((await g.check("stt", { ip: "a", device: "phone-0001" })).ok).toBe(true);
  });

  it("has a whole-site cap", async () => {
    const g = createGuard({ limits: { tts: { device: 100, ip: 100, site: 2 } } });
    await g.check("tts", { ip: "a" }); await g.check("tts", { ip: "b" });
    expect(await g.check("tts", { ip: "c" })).toMatchObject({ ok: false, scope: "site" });
  });

  it("reads caps from the environment", () => {
    expect(limitsFrom({ LIMIT_STT_DEVICE: "800" }).stt.device).toBe(800);
    expect(limitsFrom({}).tts).toEqual(DEFAULT_LIMITS.tts);
  });

  it("knows our own site", () => {
    expect(sameSite({ origin: "https://shop.example", host: "shop.example" })).toBe(true);
    expect(sameSite({ origin: "https://evil.example", host: "shop.example" })).toBe(false);
    expect(sameSite({ origin: "https://evil.example", host: "x", allowed: ["https://evil.example"] })).toBe(true);
    expect(sameSite({ origin: "http://localhost:5173", host: "localhost:8787" })).toBe(true);
    expect(sameSite({ origin: "http://localhost:5173", host: "shop.example" })).toBe(false);
    expect(sameSite({ host: "shop.example", fetchSite: "cross-site" })).toBe(false);
    expect(sameSite({ origin: "https://shop.example", host: "internal:3000", forwardedHost: "shop.example" })).toBe(true);
    expect(sameSite({ origin: "null", host: "shop.example" })).toBe(false);
  });

  it("only takes sensible device ids", () => {
    expect(deviceOf("3f1c2a9e-1b2c-4d5e-8f90-123456789abc")).toBeTruthy();
    expect(deviceOf("x")).toBeNull();
    expect(deviceOf("<script>")).toBeNull();
  });

  it("measures WAV length from its header", () => {
    const wav = (seconds) => {
      const head = Buffer.alloc(44);
      head.write("RIFF", 0); head.writeUInt32LE(32000, 28);
      return Buffer.concat([head, Buffer.alloc(Math.round(seconds * 32000))]).toString("base64");
    };
    expect(audioProblem(wav(3), "audio/wav")).toBeNull();
    expect(audioProblem(wav(21), "audio/wav")).toBe("too_long");
    expect(audioProblem("A".repeat(300 * 1024), "audio/webm")).toBe("too_long");
    expect(audioProblem("A".repeat(20 * 1024), "audio/webm")).toBeNull();
    expect(audioProblem("", "audio/wav")).toBe("no_audio");
  });
});
