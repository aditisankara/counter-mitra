// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

let kept: Map<string, string>, full: boolean;
const storage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => { if (full) throw new DOMException("full", "QuotaExceededError"); kept.set(k, v); },
};
const last = <T>(x: readonly T[]) => x[x.length - 1];
const open = async () => { vi.resetModules(); return import("./diary"); };
beforeEach(() => { vi.unstubAllGlobals(); kept = new Map(); full = false; vi.stubGlobal("localStorage", storage); });

describe("the diary", () => {
  it("ties every step to its question, and survives the app closing", async () => {
    const a = await open();
    a.beginRequest("counter", { items: 86 });
    a.note("api stt FAILED", { error: new TypeError("Load failed") }, true);
    a.endRequest("answer", { outcome: "ERROR" });
    const b = await open();
    const [ask, failed, answer] = b.diary();
    expect([ask.k, failed.k, answer.k]).toEqual(["ask", "api stt FAILED", "answer"]);
    expect(failed.d).toEqual({ error: "TypeError: Load failed" });
    expect(new Set([ask.r, failed.r, answer.r]).size).toBe(1);
    b.note("later", undefined, true);
    expect(last(b.diary()).n).toBe(answer.n + 1);
  });

  it("keeps only the latest, so storage never fills", async () => {
    const a = await open();
    for (let i = 0; i < 1000; i++) a.note("x", { i });
    expect(a.diary()).toHaveLength(400);
    expect(last(a.diary()).d).toEqual({ i: 999 });
  });

  it("sends nothing unless it is switched on", async () => {
    const send = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", send);
    const a = await open();
    a.note("x");
    await a.send();
    expect(send).not.toHaveBeenCalled();
    a.setSharing(true);
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  });

  it("sends what happened offline once the connection is back, and only once", async () => {
    kept.set("diary-share", "1");
    const bodies: { entries: { k: string }[] }[] = [];
    let offline = true;
    vi.stubGlobal("fetch", vi.fn(async (_u: string, o: RequestInit) => {
      if (offline) throw new TypeError("Load failed");
      bodies.push(JSON.parse(o.body as string));
      return new Response("{}");
    }));
    const a = await open();
    a.note("asked offline");
    await a.send();
    offline = false;
    await a.send();
    await a.send();
    expect(bodies.map((b) => b.entries.map((e) => e.k))).toEqual([["asked offline"]]);
  });

  it("never throws, even with storage full", async () => {
    const a = await open();
    full = true;
    const loop: Record<string, unknown> = {}; loop.self = loop;
    expect(() => a.note("x", loop, true)).not.toThrow();
  });
});
