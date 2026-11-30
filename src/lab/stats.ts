import type { LabClip } from "../db/types";

export interface LabStats {
  total: number;
  judged: number;
  correct: number;
  wrong: number;
  partial: number;
  /** correct / judged, 0..1 (null if nothing judged). */
  accuracy: number | null;
  medianLatencyMs: number | null;
  p90LatencyMs: number | null;
  /** Share of run clips whose round-trip was under 1.5s, 0..1. */
  under1500Rate: number | null;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

export function computeStats(clips: LabClip[]): LabStats {
  const total = clips.length;
  const judgedClips = clips.filter((c) => c.judged !== "unjudged");
  const correct = clips.filter((c) => c.judged === "correct").length;
  const wrong = clips.filter((c) => c.judged === "wrong").length;
  const partial = clips.filter((c) => c.judged === "partial").length;

  const latencies = clips
    .map((c) => c.elapsedMs)
    .filter((v): v is number => typeof v === "number")
    .sort((a, b) => a - b);

  const under = latencies.filter((v) => v < 1500).length;

  return {
    total,
    judged: judgedClips.length,
    correct,
    wrong,
    partial,
    accuracy: judgedClips.length ? correct / judgedClips.length : null,
    medianLatencyMs: latencies.length ? percentile(latencies, 50) : null,
    p90LatencyMs: latencies.length ? percentile(latencies, 90) : null,
    under1500Rate: latencies.length ? under / latencies.length : null,
  };
}
