import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// engines.ts keeps its state at module level, so each test loads a fresh copy.
const fresh = async () => {
  vi.resetModules();
  return import("./engines");
};

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("speech service limits", () => {
  it("a 429 rests the speech service quietly: no 'refused' label", async () => {
    const e = await fresh();
    e.noteServer(true, 429, 600);
    expect(e.speechServiceResting()).toBe(true);
    expect(e.speechState()).toBe("ok");
  });

  it("the rest follows Retry-After, but never longer than an hour", async () => {
    vi.useFakeTimers();
    const e = await fresh();
    e.noteServer(true, 429, 30 * 3600);
    vi.advanceTimersByTime(59 * 60_000);
    expect(e.speechServiceResting()).toBe(true);
    vi.advanceTimersByTime(2 * 60_000);
    expect(e.speechServiceResting()).toBe(false);
  });

  it("each phone sends the same id on every paid call", async () => {
    const e = await fresh();
    const a = e.paidHeaders()["X-Counter-Device"];
    expect(a).toMatch(/^[A-Za-z0-9-]{8,64}$/);
    const again = await fresh();
    expect(again.paidHeaders()["X-Counter-Device"]).toBe(a);
  });
});
