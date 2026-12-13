// DB + network layer for the mandi price-review nudge. Owner-facing only; the
// counter (helper) never touches this. Everything degrades silently: no key, no
// network, or no configured area => no cache update and no nudges.

import { dismissAlert, serverNudges } from "../alerts/alerts";
import { db, getSettings } from "../db/db";
import type { Item, MandiBaseline, MandiPrice } from "../db/types";
import {
  COMMODITY_BY_ITEM,
  DEFAULT_MANDI_THRESHOLD_PCT,
  commodityForItem,
  recordForMapping,
} from "./commodities";
import { buildMarketCache, keyDate, type MandiMarketRow } from "./accrue";
import { bargainNumber, type Bargain } from "./bargain";
import { cheapestMarket, type Cheapest } from "./cheapest";
import { buyTiming, type BuyTiming } from "./trend";
import { samplePriceHistory } from "./fixtures/priceHistory.sample";
import type { MandiMarketPrice, MandiPricePoint } from "../db/types";
import { type NudgeCandidate, type Nudge, collectNudges, makeSimulatedPriceAlert } from "./nudge";

const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;

export type { MandiMarketRow };

export interface MandiFeed {
  date: string | null;
  records: { commodity: string; modalPrice: number; date?: string | null; observationCount?: number; basis?: string }[];
  /** Per-market detail (optional; older servers omit it). */
  markets?: MandiMarketRow[];
}

/** YYYY-MM-DD for an epoch ms (local date). */
function ymd(now: number): string {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Fetch the latest feed from the backend proxy. Returns null if unavailable. */
export async function fetchMandiFeed(
  state: string,
  district?: string,
): Promise<MandiFeed | null> {
  try {
    const res = await fetch("/api/mandi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state, district: district || undefined }),
    });
    if (!res.ok) return null; // 503 no_key, upstream error, etc. — skip silently.
    const data = (await res.json()) as MandiFeed;
    if (!Array.isArray(data.records)) return null;
    return data;
  } catch {
    return null; // offline / network error — keep yesterday's cache, no nudge churn.
  }
}

/** Overwrite the cache with the wholesale price for each tracked commodity key. */
export async function cacheFeed(feed: MandiFeed, now = Date.now()): Promise<void> {
  // One price per canonical key (several items can share a key, e.g. rice grades).
  const seen = new Map<string, number>();
  for (const map of Object.values(COMMODITY_BY_ITEM)) {
    if (seen.has(map.key)) continue;
    const record = recordForMapping(map, feed.records);
    if (record) seen.set(map.key, record.modalPrice);
  }
  const rows: MandiPrice[] = [];
  for (const [commodity, modalPrice] of seen) {
    const map = Object.values(COMMODITY_BY_ITEM).find((entry) => entry.key === commodity);
    const record = map ? recordForMapping(map, feed.records) : null;
    rows.push({ commodity, modalPrice, date: record?.date ?? feed.date, fetchedAt: now });
  }
  if (rows.length) await db.mandiPrices.bulkPut(rows);
}

/**
 * Cache the per-market rows and accrue the daily history. Two writes:
 *  - mandiMarketPrices: latest modal per (canonical key, market) — powers the
 *    bargaining number and "cheapest nearby mandi".
 *  - mandiPriceHistory: one representative point per (key, date) — the mean of
 *    that key's markets that day. Deduped: a (key, date) already stored is skipped,
 *    so repeated same-day fetches don't double-count and history is one row/day.
 */
export async function cacheMarketPrices(feed: MandiFeed, now = Date.now()): Promise<void> {
  const markets = feed.markets ?? [];
  if (!markets.length) return;
  const existing = await db.mandiPriceHistory.toArray();
  // Demo rows must never block a real observation for the same date.
  const existingKeyDates = new Set(existing.filter((p) => p.source !== "demo").map((p) => keyDate(p.commodity, p.date)));
  const { marketRows, points } = buildMarketCache(markets, feed.date, now, existingKeyDates);
  if (marketRows.length) await db.mandiMarketPrices.bulkPut(marketRows);
  if (points.length) await db.mandiPriceHistory.bulkAdd(points.map((point) => ({ ...point, source: "live" as const })));
}

/**
 * Anchor/refresh baselines for every tracked item. Called after a fetch. A
 * baseline is (re)anchored when it's missing OR the owner changed the retail
 * price after it was last anchored (so the comparison restarts from "now").
 */
export async function syncBaselines(now = Date.now()): Promise<void> {
  const [items, prices, baselines] = await Promise.all([
    db.items.toArray(),
    db.mandiPrices.toArray(),
    db.mandiBaselines.toArray(),
  ]);
  const priceByKey = new Map(prices.map((p) => [p.commodity, p]));
  const baseByItem = new Map(baselines.map((b) => [b.itemId, b]));

  const puts: MandiBaseline[] = [];
  for (const item of items) {
    if (item.id == null) continue;
    const map = commodityForItem(item.name);
    if (!map) continue;
    const cached = priceByKey.get(map.key);
    if (!cached) continue; // no wholesale price yet for this commodity.
    const existing = baseByItem.get(item.id);
    const needsAnchor = !existing || item.updatedAt > existing.anchoredAt;
    if (needsAnchor) {
      puts.push({
        itemId: item.id,
        commodity: map.key,
        baselinePrice: cached.modalPrice,
        baselineDate: cached.date,
        anchoredAt: now,
      });
    }
  }
  if (puts.length) await db.mandiBaselines.bulkPut(puts);
}

/** Re-anchor one item to the current wholesale price (used on dismiss). */
export async function dismissNudge(itemId: number, now = Date.now()): Promise<void> {
  dismissAlert(itemId, now);
  const item = await db.items.get(itemId);
  if (!item) return;
  const map = commodityForItem(item.name);
  if (!map) return;
  const cached = await db.mandiPrices.get(map.key);
  if (!cached) return;
  await db.mandiBaselines.put({
    itemId,
    commodity: map.key,
    baselinePrice: cached.modalPrice,
    baselineDate: cached.date,
    anchoredAt: now,
  });
}

/** Items to review: from the server's daily check when alerts are on, else worked out here. */
export async function getNudges(): Promise<Nudge[]> {
  const fromServer = serverNudges();
  const settings = await getSettings();
  if (fromServer?.length) return fromServer;
  const threshold = settings.mandiThresholdPct ?? DEFAULT_MANDI_THRESHOLD_PCT;
  const [items, prices, baselines] = await Promise.all([
    db.items.toArray(),
    db.mandiPrices.toArray(),
    db.mandiBaselines.toArray(),
  ]);
  const priceByKey = new Map(prices.map((p) => [p.commodity, p]));
  const baseByItem = new Map(baselines.map((b) => [b.itemId, b]));

  const candidates: NudgeCandidate[] = [];
  for (const item of items as Item[]) {
    if (item.id == null) continue;
    const base = baseByItem.get(item.id);
    if (!base) continue;
    const cached = priceByKey.get(base.commodity);
    candidates.push({
      itemId: item.id,
      itemName: item.name,
      retailPrice: item.pricePerUnit,
      retailUpdatedAt: item.updatedAt,
      baseline: {
        commodity: base.commodity,
        baselinePrice: base.baselinePrice,
        baselineDate: base.baselineDate,
        anchoredAt: base.anchoredAt,
      },
      currentWholesale: cached ? cached.modalPrice : null,
      currentDate: cached ? cached.date : null,
    });
  }
  const real = collectNudges(candidates, threshold);
  if (real.length || settings.simulatedPriceAlertDismissedAt) return real;
  const simulated = makeSimulatedPriceAlert(items);
  return simulated ? [simulated] : [];
}

// ── Owner market insights (bargaining number; cheapest + timing added below) ──

/** Per-item market insight shown in the owner's "Market" panel. */
export interface MarketInsight {
  itemId: number;
  itemName: string;
  baseUnit: string;
  retailPrice: number;
  /** Canonical commodity key. */
  commodity: string;
  /** Supplier bargaining number (today's wholesale ₹/kg), or null. */
  bargain: Bargain | null;
  /** Cheapest market in the fetched area, or null. */
  cheapest: Cheapest | null;
  /** Good-time-to-buy verdict from accumulated history, or null (no history yet). */
  timing: BuyTiming | null;
  /** Makes sample-history signals visibly distinguishable from accumulated data. */
  timingSource: "live" | "demo" | null;
}

/** Group cached market rows by canonical commodity key. */
async function marketRowsByKey(): Promise<Map<string, MandiMarketPrice[]>> {
  const rows = await db.mandiMarketPrices.toArray();
  const byKey = new Map<string, MandiMarketPrice[]>();
  for (const r of rows) {
    const list = byKey.get(r.commodity);
    if (list) list.push(r);
    else byKey.set(r.commodity, [r]);
  }
  return byKey;
}

/** Bargaining number for one commodity key (reads the owner's own-market setting). */
export async function getBargain(key: string): Promise<Bargain | null> {
  const [rows, settings] = await Promise.all([
    db.mandiMarketPrices.where("commodity").equals(key).toArray(),
    getSettings(),
  ]);
  return bargainNumber(rows, settings.mandiMarket);
}

/** Cheapest market for one commodity key. */
export async function getCheapest(key: string): Promise<Cheapest | null> {
  const [rows, settings] = await Promise.all([
    db.mandiMarketPrices.where("commodity").equals(key).toArray(),
    getSettings(),
  ]);
  return cheapestMarket(rows, settings.mandiMarket);
}

/** Good-time-to-buy verdict for one commodity key, from accumulated history. */
export async function getBuyTiming(key: string): Promise<BuyTiming | null> {
  const settings = await getSettings();
  const rows = await db.mandiPriceHistory.where("commodity").equals(key).toArray();
  const points = rows.filter((point) => settings.ownerDemoMode ? point.source === "demo" : point.source !== "demo");
  return buyTiming(points);
}

/**
 * Seed ~30 days of demo history, but only when the history table is empty, so a
 * fresh demo can show "good time to buy" immediately. Clearly demo data; real
 * accrual (maybeRefreshMandi) takes over from there. Returns rows added (0 = skipped).
 */
export async function seedMandiHistoryIfEmpty(now = Date.now()): Promise<number> {
  const count = await db.mandiPriceHistory.filter((point) => point.source === "demo").count();
  if (count > 0) return 0;
  const rows: MandiPricePoint[] = samplePriceHistory(now);
  await db.mandiPriceHistory.bulkAdd(rows);
  return rows.length;
}

/**
 * Build the per-item market insights for every tracked+mapped item that has
 * cached market data. The owner's "Market" panel renders this list.
 */
export async function getMarketInsights(): Promise<MarketInsight[]> {
  const [items, settings, byKey, history] = await Promise.all([
    db.items.toArray(),
    getSettings(),
    marketRowsByKey(),
    db.mandiPriceHistory.toArray(),
  ]);

  // History grouped by key, for buy-timing.
  const histByKey = new Map<string, MandiPricePoint[]>();
  const selectedHistory = history.filter((point) => settings.ownerDemoMode
    ? point.source === "demo"
    : point.source !== "demo");
  for (const p of selectedHistory) {
    const list = histByKey.get(p.commodity);
    if (list) list.push(p);
    else histByKey.set(p.commodity, [p]);
  }

  const out: MarketInsight[] = [];
  for (const item of items) {
    if (item.id == null) continue;
    const map = commodityForItem(item.name);
    if (!map) continue;
    const rows = byKey.get(map.key);
    const points = histByKey.get(map.key) ?? [];
    // Show an item if it has either live market rows or accumulated history.
    if ((!rows || !rows.length) && !points.length) continue;
    out.push({
      itemId: item.id,
      itemName: item.name,
      baseUnit: item.baseUnit,
      retailPrice: item.pricePerUnit,
      commodity: map.key,
      bargain: rows ? bargainNumber(rows, settings.mandiMarket) : null,
      cheapest: rows ? cheapestMarket(rows, settings.mandiMarket) : null,
      timing: buyTiming(points),
      timingSource: points.length ? (settings.ownerDemoMode ? "demo" : "live") : null,
    });
  }
  return out;
}

export interface RefreshResult {
  ran: boolean;
  reason?: "no-state" | "fresh" | "fetch-failed";
}

/**
 * Daily fetch-on-open with a 24h guard. Safe to call on every app open: it only
 * hits the network when the area is configured and the last fetch was >24h ago
 * (or `force`). No offline handling by design — if the fetch fails we just keep
 * the previous cache and nudges.
 */
export async function maybeRefreshMandi(
  opts: { force?: boolean; now?: number } = {},
): Promise<RefreshResult> {
  const now = opts.now ?? Date.now();
  const settings = await getSettings();
  const state = (settings.mandiState ?? "").trim();
  if (!state) return { ran: false, reason: "no-state" };
  const last = settings.mandiLastFetchAt ?? 0;
  if (!opts.force && now - last < TWENTY_FOUR_HOURS) {
    return { ran: false, reason: "fresh" };
  }
  const feed = await fetchMandiFeed(state, settings.mandiDistrict);
  if (!feed) return { ran: false, reason: "fetch-failed" };
  await cacheFeed(feed, now);
  await cacheMarketPrices(feed, now); // per-market cache + daily history accrual
  await syncBaselines(now);
  await db.settings.update("singleton", { mandiLastFetchAt: now });
  return { ran: true };
}

export { ymd };
