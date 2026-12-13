import { describe, expect, it } from "vitest";
import { buildMarketCache, keyDate, type MandiMarketRow } from "./accrue";

const row = (p: Partial<MandiMarketRow> & { commodity: string; modal: number }): MandiMarketRow => ({
  market: "Market A",
  district: "Bangalore",
  min: null,
  max: null,
  date: "2026-12-10",
  ...p,
});

describe("buildMarketCache — market rows", () => {
  it("maps feed commodities to canonical keys and keeps one row per (key, market)", () => {
    const { marketRows } = buildMarketCache(
      [
        row({ commodity: "Onion", market: "Binny Mill", modal: 2000 }),
        row({ commodity: "Onion", market: "KR Market", modal: 2400 }),
        row({ commodity: "Potato", market: "KR Market", modal: 1500 }),
      ],
      "2026-12-10",
      1000,
      new Set(),
    );
    expect(marketRows).toHaveLength(3);
    const onion = marketRows.filter((r) => r.commodity === "onion");
    expect(onion.map((r) => r.market).sort()).toEqual(["Binny Mill", "KR Market"]);
    expect(marketRows.every((r) => r.fetchedAt === 1000)).toBe(true);
  });

  it("averages same-day varieties instead of depending on API row order", () => {
    const { marketRows } = buildMarketCache(
      [
        row({ commodity: "Onion", market: "KR Market", modal: 2000 }),
        row({ commodity: "Onion", market: "KR Market", modal: 2500 }),
      ],
      "2026-12-10",
      1,
      new Set(),
    );
    expect(marketRows).toHaveLength(1);
    expect(marketRows[0].modal).toBe(2250);
  });

  it("keeps the newest dated report for each market", () => {
    const { marketRows } = buildMarketCache(
      [
        row({ commodity: "Onion", market: "KR Market", modal: 2500, date: "2026-12-10" }),
        row({ commodity: "Onion", market: "KR Market", modal: 2100, date: "2026-12-09" }),
        row({ commodity: "Onion", market: "KR Market", modal: 2700, date: "2026-12-11" }),
      ],
      "2026-12-11", 1, new Set(),
    );
    expect(marketRows[0]).toMatchObject({ modal: 2700, date: "2026-12-11" });
  });

  it("drops untracked commodities and non-positive modals", () => {
    const { marketRows } = buildMarketCache(
      [
        row({ commodity: "Dragonfruit", market: "KR Market", modal: 9000 }),
        row({ commodity: "Onion", market: "KR Market", modal: 0 }),
      ],
      "2026-12-10",
      1,
      new Set(),
    );
    expect(marketRows).toHaveLength(0);
  });
});

describe("buildMarketCache — daily history", () => {
  it("writes one point per (commodity, date) as the mean of that day's markets", () => {
    const { points } = buildMarketCache(
      [
        row({ commodity: "Onion", market: "A", modal: 2000 }),
        row({ commodity: "Onion", market: "B", modal: 2400 }),
      ],
      "2026-12-10",
      1,
      new Set(),
    );
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ commodity: "onion", date: "2026-12-10", modal: 2200 });
  });

  it("skips a (commodity, date) already stored — dedupe on re-fetch", () => {
    const existing = new Set([keyDate("onion", "2026-12-10")]);
    const { points } = buildMarketCache(
      [row({ commodity: "Onion", market: "A", modal: 2000 })],
      "2026-12-10",
      1,
      existing,
    );
    expect(points).toHaveLength(0);
  });

  it("falls back to the feed date when a row omits its own date", () => {
    const { points, marketRows } = buildMarketCache(
      [row({ commodity: "Onion", market: "A", modal: 2000, date: null })],
      "2026-12-09",
      1,
      new Set(),
    );
    expect(points[0].date).toBe("2026-12-09");
    expect(marketRows[0].date).toBe("2026-12-09");
  });
});
