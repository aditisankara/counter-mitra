import { describe, expect, it } from "vitest";
import {
  type NudgeCandidate,
  collectNudges,
  makeSimulatedPriceAlert,
  nudgeMessage,
  pctChange,
  shouldNudge,
  toNudge,
} from "./nudge";

function candidate(over: Partial<NudgeCandidate> = {}): NudgeCandidate {
  return {
    itemId: 1,
    itemName: "Sugar",
    retailPrice: 50,
    retailUpdatedAt: 1_000,
    baseline: {
      commodity: "sugar",
      baselinePrice: 3800,
      baselineDate: "2026-12-06",
      anchoredAt: 2_000, // anchored AFTER the retail price was set
    },
    currentWholesale: 3800,
    currentDate: "2026-12-07",
    ...over,
  };
}

describe("pctChange", () => {
  it("is positive when the price rose", () => {
    expect(pctChange(3800, 4104)).toBeCloseTo(8, 5);
  });
  it("is negative when the price fell", () => {
    expect(pctChange(100, 90)).toBeCloseTo(-10, 5);
  });
  it("is 0 for a non-positive baseline (avoids divide-by-zero)", () => {
    expect(pctChange(0, 50)).toBe(0);
  });
});

describe("shouldNudge", () => {
  it("fires when the rise meets the threshold", () => {
    const c = candidate({ currentWholesale: 4104 }); // +8%
    expect(shouldNudge(c, 7)).toBe(true);
  });

  it("does not fire below the threshold", () => {
    const c = candidate({ currentWholesale: 3990 }); // +5%
    expect(shouldNudge(c, 7)).toBe(false);
  });

  it("never fires on a price DROP", () => {
    const c = candidate({ currentWholesale: 3000 }); // -21%
    expect(shouldNudge(c, 7)).toBe(false);
  });

  it("does not fire when there is no current wholesale price", () => {
    const c = candidate({ currentWholesale: null });
    expect(shouldNudge(c, 7)).toBe(false);
  });

  it("does not fire when the owner changed the price after the baseline (stale)", () => {
    // retailUpdatedAt > anchoredAt => the baseline predates the latest edit.
    const c = candidate({ currentWholesale: 4104, retailUpdatedAt: 9_999 });
    expect(shouldNudge(c, 7)).toBe(false);
  });

  it("fires exactly at the threshold", () => {
    const c = candidate({ currentWholesale: 3800 * 1.07 });
    expect(shouldNudge(c, 7)).toBe(true);
  });
});

describe("toNudge / collectNudges", () => {
  it("rounds the percentage and carries dates", () => {
    const n = toNudge(candidate({ currentWholesale: 4104 }), 7);
    expect(n).not.toBeNull();
    expect(n?.pctUp).toBe(8);
    expect(n?.baselineDate).toBe("2026-12-06");
    expect(n?.currentDate).toBe("2026-12-07");
  });

  it("returns null when it shouldn't nudge", () => {
    expect(toNudge(candidate({ currentWholesale: 3800 }), 7)).toBeNull();
  });

  it("sorts biggest rise first and drops the rest", () => {
    const cands = [
      candidate({ itemId: 1, itemName: "Sugar", currentWholesale: 3800 * 1.08 }),
      candidate({ itemId: 2, itemName: "Onion", baseline: { commodity: "onion", baselinePrice: 1000, baselineDate: null, anchoredAt: 2_000 }, currentWholesale: 1300 }), // +30%
      candidate({ itemId: 3, itemName: "Salt", currentWholesale: 3800 }), // flat -> dropped
    ];
    const nudges = collectNudges(cands, 7);
    expect(nudges.map((n) => n.itemName)).toEqual(["Onion", "Sugar"]);
  });
});

describe("nudgeMessage", () => {
  it("reads as a flag, not a new price", () => {
    const n = toNudge(candidate({ currentWholesale: 4104 }), 7)!;
    const msg = nudgeMessage(n);
    expect(msg).toContain("Sugar");
    expect(msg).toContain("~8%");
    expect(msg).toContain("₹50");
    expect(msg).toMatch(/review/i);
  });
});

describe("makeSimulatedPriceAlert", () => {
  it("creates a clearly marked price-rise alert for the seeded Onion item", () => {
    const n = makeSimulatedPriceAlert(
      [{ id: 7, name: "Onion", pricePerUnit: 60 }],
      Date.parse("2026-12-13T12:00:00Z"),
    );
    expect(n).toMatchObject({
      itemId: 7,
      itemName: "Onion",
      pctUp: 18,
      retailPrice: 60,
      suggested: 71,
      simulated: true,
      baselineDate: "2026-12-06",
      currentDate: "2026-12-13",
    });
  });

  it("does not fabricate an alert when Onion is not in the catalogue", () => {
    expect(makeSimulatedPriceAlert([{ id: 1, name: "Sugar", pricePerUnit: 50 }])).toBeNull();
  });
});
