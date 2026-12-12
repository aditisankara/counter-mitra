import { describe, expect, it } from "vitest";
import { buyTiming, type PricePoint } from "./trend";

/** n daily points at `base`, with the final point overridden to `last`. */
function series(base: number, n: number, last?: number): PricePoint[] {
  const pts: PricePoint[] = [];
  for (let i = 0; i < n; i++) {
    const day = String(i + 1).padStart(2, "0");
    pts.push({ date: `2026-11-${day}`, modal: base });
  }
  if (last != null) pts[pts.length - 1].modal = last;
  return pts;
}

describe("buyTiming", () => {
  it("flags 'low' when today is well below the window median", () => {
    const t = buyTiming(series(2000, 15, 1800), { lowPct: 7 });
    expect(t?.verdict).toBe("low");
    expect(t?.currentVsMedianPct).toBeLessThan(0);
    expect(t?.haveEnough).toBe(true);
  });

  it("flags 'high' when today is well above the window median", () => {
    const t = buyTiming(series(2000, 15, 2300), { lowPct: 7 });
    expect(t?.verdict).toBe("high");
  });

  it("is 'normal' near the median", () => {
    const t = buyTiming(series(2000, 15, 2010), { lowPct: 7 });
    expect(t?.verdict).toBe("normal");
  });

  it("haveEnough is false below the minimum point count", () => {
    const t = buyTiming(series(2000, 5, 1800), { minPoints: 10 });
    expect(t?.haveEnough).toBe(false);
  });

  it("sorts unordered points and uses the latest date as current", () => {
    const pts: PricePoint[] = [
      { date: "2026-11-03", modal: 1800 },
      { date: "2026-11-01", modal: 2000 },
      { date: "2026-11-02", modal: 2000 },
    ];
    const t = buyTiming(pts, { minPoints: 1, lowPct: 7 });
    expect(t?.current).toBe(1800);
    expect(t?.verdict).toBe("low");
  });

  it("returns null with no usable points", () => {
    expect(buyTiming([])).toBeNull();
  });
});
