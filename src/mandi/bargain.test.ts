import { describe, expect, it } from "vitest";
import { bargainNumber } from "./bargain";
import type { MandiMarketPrice } from "../db/types";

const mk = (market: string, modal: number): MandiMarketPrice => ({
  commodity: "onion",
  market,
  district: "Bangalore",
  modal,
  min: null,
  max: null,
  date: "2026-12-10",
  fetchedAt: 1,
});

describe("bargainNumber", () => {
  it("converts modal ₹/quintal to ₹/kg", () => {
    const b = bargainNumber([mk("A", 2000)]);
    expect(b?.perKg).toBe(20);
    expect(b?.perQuintal).toBe(2000);
  });

  it("prefers the owner's own market when present", () => {
    const b = bargainNumber([mk("KR Market", 2400), mk("Binny Mill", 2000)], "binny mill");
    expect(b?.basis).toBe("own");
    expect(b?.market).toBe("Binny Mill");
    expect(b?.perKg).toBe(20);
  });

  it("falls back to the area mean when the owner's market isn't in the feed", () => {
    const b = bargainNumber([mk("A", 2000), mk("B", 2400)], "Nowhere Mandi");
    expect(b?.basis).toBe("average");
    expect(b?.perQuintal).toBe(2200);
    expect(b?.perKg).toBe(22);
  });

  it("returns null with no usable rows", () => {
    expect(bargainNumber([])).toBeNull();
    expect(bargainNumber([mk("A", 0)])).toBeNull();
  });
});
