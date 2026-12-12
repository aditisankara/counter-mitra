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
      absoluteChange: 20,
      percentChange: 20,
      median: 110,
      direction: "up",
    });
  });

  it("handles even medians and empty data", () => {
    expect(median([2, 1, 4, 3])).toBe(2.5);
    expect(describeSeries([])).toBeNull();
  });
});
