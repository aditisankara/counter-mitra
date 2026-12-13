// Pure per-market cache + daily-history builder — no DB, no network, so the
// dedupe rule is easy to test. mandiData.ts wraps this with the actual Dexie I/O.
//
// Prices are wholesale ₹/quintal throughout. A feed row's free-text commodity is
// mapped to our canonical key; untracked commodities are dropped.

import type { MandiMarketPrice, MandiPricePoint } from "../db/types";
import { keyForCommodity } from "./commodities";

/** One per-market row as returned by /api/mandi. */
export interface MandiMarketRow {
  market: string;
  district: string;
  commodity: string;
  modal: number;
  min: number | null;
  max: number | null;
  date: string | null;
}

export interface MarketCacheResult {
  /** Latest modal per (key, market) — upsert into mandiMarketPrices. */
  marketRows: MandiMarketPrice[];
  /** New daily points to append to mandiPriceHistory (already deduped). */
  points: MandiPricePoint[];
}

/** `${commodity}|${date}` key for history dedupe. */
export function keyDate(commodity: string, date: string): string {
  return `${commodity}|${date}`;
}

/**
 * Turn the feed's per-market rows into the rows to cache and the daily history
 * points to append. One representative history point per (commodity, date) — the
 * mean of that commodity's markets that day — and only for (commodity, date) pairs
 * not already stored (`existingKeyDates`), so history stays one row per day.
 */
export function buildMarketCache(
  markets: MandiMarketRow[],
  feedDate: string | null,
  now: number,
  existingKeyDates: Set<string>,
): MarketCacheResult {
  const latest = new Map<string, { commodity: string; market: string; district: string; date: string | null; sum: number; n: number; min: number | null; max: number | null }>();
  const byKeyDate = new Map<string, { commodity: string; sum: number; n: number; date: string }>();

  for (const r of markets) {
    if (!(r.modal > 0)) continue;
    const key = keyForCommodity(r.commodity);
    if (!key) continue; // untracked commodity.
    const market = r.market || "(unknown)";
    const date = r.date ?? feedDate;
    const cacheKey = `${key}|${market}`;
    const rowDate = date ?? null;
    const current = latest.get(cacheKey);
    // Keep the newest report for each market. If several varieties share that
    // market and day, use their explicit average rather than API row order.
    if (!current || (rowDate && (!current.date || rowDate > current.date))) {
      latest.set(cacheKey, { commodity: key, market, district: r.district || "", date: rowDate, sum: r.modal, n: 1, min: r.min ?? null, max: r.max ?? null });
    } else if (rowDate === current.date) {
      current.sum += r.modal;
      current.n += 1;
      if (r.min != null) current.min = current.min == null ? r.min : Math.min(current.min, r.min);
      if (r.max != null) current.max = current.max == null ? r.max : Math.max(current.max, r.max);
    }
    if (date) {
      const dk = keyDate(key, date);
      const cur = byKeyDate.get(dk) ?? { commodity: key, sum: 0, n: 0, date };
      cur.sum += r.modal;
      cur.n += 1;
      byKeyDate.set(dk, cur);
    }
  }

  const points: MandiPricePoint[] = [];
  for (const v of byKeyDate.values()) {
    if (existingKeyDates.has(keyDate(v.commodity, v.date))) continue;
    points.push({
      commodity: v.commodity,
      modal: Math.round(v.sum / v.n),
      date: v.date,
      fetchedAt: now,
    });
  }

  const marketRows: MandiMarketPrice[] = [...latest.values()].map((row) => ({
    commodity: row.commodity, market: row.market, district: row.district,
    modal: Math.round(row.sum / row.n), min: row.min, max: row.max,
    date: row.date, fetchedAt: now,
  }));
  return { marketRows, points };
}
