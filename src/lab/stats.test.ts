import { describe, expect, it } from "vitest";
import type { LabClip } from "../db/types";
import { computeStats } from "./stats";

function clip(p: Partial<LabClip>): LabClip {
  return {
    label: "x",
    transcript: null,
    detectedLanguage: null,
    elapsedMs: null,
    serverTimeMs: null,
    adapterId: "mock",
    judged: "unjudged",
    recordedAt: 0,
    ...p,
  };
}

describe("computeStats", () => {
  it("handles an empty set", () => {
    const s = computeStats([]);
    expect(s.total).toBe(0);
    expect(s.accuracy).toBeNull();
    expect(s.medianLatencyMs).toBeNull();
    expect(s.under1500Rate).toBeNull();
  });

  it("computes accuracy over judged clips only", () => {
    const s = computeStats([
      clip({ judged: "correct" }),
      clip({ judged: "wrong" }),
      clip({ judged: "unjudged" }),
    ]);
    expect(s.total).toBe(3);
    expect(s.judged).toBe(2);
    expect(s.accuracy).toBe(0.5);
  });

  it("computes latency percentiles and under-1.5s rate", () => {
    const s = computeStats([
      clip({ elapsedMs: 500 }),
      clip({ elapsedMs: 1000 }),
      clip({ elapsedMs: 2000 }),
      clip({ elapsedMs: 3000 }),
    ]);
    expect(s.medianLatencyMs).toBe(2000);
    expect(s.under1500Rate).toBe(0.5);
    expect(s.p90LatencyMs).toBe(3000);
  });
});
