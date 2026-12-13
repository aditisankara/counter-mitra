import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../audio/recorder", () => ({
  PushToTalkRecorder: class {
    async start() {}
    async stop() {
      return { base64: "UklGRg==", small: null, samples: new Float32Array(16), peak: 0.5, durationMs: 1200, wav: new Blob() };
    }
  },
}));
vi.mock("../offline/ears", () => ({ earsReady: () => false, earsSaved: () => false }));

const { SarvamAdapter } = await import("./sarvamAdapter");
const { speechServiceResting, speechState } = await import("../speech/engines");

const phone = { transcript: "sugar", alternatives: ["sugar"], detectedLanguage: "en", elapsedMs: 5, serverTimeMs: null, adapterId: "on-device", sure: true };
const reply = (status: number, headers: Record<string, string> = {}) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "too_many" }), { status, headers })));

afterEach(() => vi.unstubAllGlobals());

describe("Sarvam says no more today", () => {
  it("the phone's own model answers instead, with no error and no 'refused' label", async () => {
    reply(429, { "retry-after": "600" });
    const c = new SarvamAdapter("", "transcribe", () => Promise.resolve(phone)).create();
    await c.start();
    await expect(c.stop()).resolves.toMatchObject({ transcript: "sugar" });
    expect(speechServiceResting()).toBe(true);
    expect(speechState()).toBe("ok");
  });

  it("a recording that is too long is worked out on the phone too", async () => {
    reply(413);
    const c = new SarvamAdapter("", "transcribe", () => Promise.resolve(phone)).create();
    await c.start();
    await expect(c.stop()).resolves.toMatchObject({ transcript: "sugar" });
  });

  it("with no model on the phone yet, the error still comes through", async () => {
    reply(429);
    const c = new SarvamAdapter("", "transcribe", () => null).create();
    await c.start();
    await expect(c.stop()).rejects.toMatchObject({ status: 429 });
  });

  it("sends the phone's id with the recording", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ text: "sugar" }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const c = new SarvamAdapter("").create();
    await c.start();
    await c.stop();
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>)["X-Counter-Device"]).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  });
});
