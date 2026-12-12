import { describe, expect, it } from "vitest";
import { describeSeries, median } from "./analytics";

describe("owner assistant analytics", () => {
  it("calculates a bounded descriptive summary", () => {
    expect(describeSeries([
      { date: "2026-01-01", value: 100 },
      { date: "2026-01-02", value: 110 },
      { date: "2026-01-03", value: 120 },
    ])).toMatchObject({
      observations: 3,
      first: 100,
      latest: 120,
      firstDate: "2026-01-01",
      latestDate: "2026-01-03",
      spanDays: 3,
      coveragePct: 100,
      absoluteChange: 20,
      percentChange: 20,
      median: 110,
      latestVsMedianPct: 9.1,
      quality: "limited",
      direction: "up",
    });
  });

  it("handles even medians and empty data", () => {
    expect(median([2, 1, 4, 3])).toBe(2.5);
    expect(describeSeries([])).toBeNull();
  });

  it("sorts, deduplicates, and ignores malformed external rows", () => {
    const result = describeSeries([
      { date: "2026-01-03", value: 130 },
      { date: "bad-date", value: 9_999 },
      { date: "2026-01-01", value: 100 },
      { date: "2026-01-03", value: 120 },
      { date: "2026-01-02", value: Number.NaN },
    ]);
    expect(result).toMatchObject({ observations: 2, first: 100, latest: 120 });
    expect(Object.values(result ?? {}).some((value) => typeof value === "number" && Number.isNaN(value))).toBe(false);
  });
});
