import { describe, expect, it } from "vitest";
import { cheapestMarket } from "./cheapest";
import type { MandiMarketPrice } from "../db/types";

const mk = (market: string, modal: number, district = "Bangalore"): MandiMarketPrice => ({
  commodity: "onion",
  market,
  district,
  modal,
  min: null,
  max: null,
  date: "2026-12-10",
  fetchedAt: 1,
});

describe("cheapestMarket", () => {
  it("finds the lowest-modal market", () => {
    const c = cheapestMarket([mk("A", 2400), mk("B", 1800), mk("C", 2000)]);
    expect(c?.market).toBe("B");
    expect(c?.perKg).toBe(18);
  });

  it("computes ₹/kg saved vs the owner's own market", () => {
    const c = cheapestMarket([mk("KR Market", 2400), mk("Cheap Mandi", 1800)], "KR Market");
    expect(c?.market).toBe("Cheap Mandi");
    expect(c?.deltaVsOwnPerKg).toBe(6); // (2400-1800)/100
  });

  it("delta is 0 when the owner's market is already cheapest", () => {
    const c = cheapestMarket([mk("KR Market", 1800), mk("Other", 2400)], "KR Market");
    expect(c?.market).toBe("KR Market");
    expect(c?.deltaVsOwnPerKg).toBe(0);
  });

  it("delta is null when the owner's market isn't in the feed", () => {
    const c = cheapestMarket([mk("A", 1800), mk("B", 2400)], "Unknown");
    expect(c?.deltaVsOwnPerKg).toBeNull();
  });

  it("returns null with no usable rows", () => {
    expect(cheapestMarket([])).toBeNull();
  });
});
