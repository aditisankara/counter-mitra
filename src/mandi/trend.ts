// Pure: "good time to buy". Compares today's wholesale modal against the median
// of a recent window. Below the window by lowPct → a good time to stock up; above
// → hold off. `haveEnough` is false until there are enough days of history, so the
// UI can hide the verdict rather than show a judgement from two data points.
// Advisory only; it never sets a price.

export interface PricePoint {
  date: string; // YYYY-MM-DD
  modal: number; // ₹/quintal
}

export interface BuyTiming {
  verdict: "low" | "normal" | "high";
  /** Current modal vs window median, whole %. Negative = below median (cheaper). */
  currentVsMedianPct: number;
  /** Enough history to trust the verdict? */
  haveEnough: boolean;
  current: number;
  median: number;
  /** Days actually in the compared window. */
  days: number;
}

export interface BuyTimingOpts {
  /** How many recent days to compare against. */
  windowDays?: number;
  /** % below/above median that counts as low/high. */
  lowPct?: number;
  /** Minimum points before `haveEnough` is true. */
  minPoints?: number;
}

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Buy-timing verdict from a commodity's daily history (any order). Returns null
 * only when there are no usable points.
 */
export function buyTiming(points: PricePoint[], opts: BuyTimingOpts = {}): BuyTiming | null {
  const windowDays = opts.windowDays ?? 21;
  const lowPct = opts.lowPct ?? 7;
  const minPoints = opts.minPoints ?? 10;

  const sorted = points
    .filter((p) => p.modal > 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (!sorted.length) return null;

  const window = sorted.slice(-windowDays);
  const current = window[window.length - 1].modal;
  const med = median(window.map((p) => p.modal));
  const pct = med > 0 ? Math.round(((current - med) / med) * 100) : 0;

  let verdict: BuyTiming["verdict"] = "normal";
  if (pct <= -lowPct) verdict = "low";
  else if (pct >= lowPct) verdict = "high";

  return {
    verdict,
    currentVsMedianPct: pct,
    haveEnough: window.length >= minPoints,
    current,
    median: med,
    days: window.length,
  };
}
