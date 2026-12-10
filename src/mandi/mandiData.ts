// DB + network layer for the mandi price-review nudge. Owner-facing only; the
// counter (helper) never touches this. Everything degrades silently: no key, no
// network, or no configured area => no cache update and no nudges.

import { db, getSettings } from "../db/db";
import type { Item, MandiBaseline, MandiPrice } from "../db/types";
import {
  COMMODITY_BY_ITEM,
  DEFAULT_MANDI_THRESHOLD_PCT,
  commodityForItem,
  priceForMapping,
} from "./commodities";
import { type NudgeCandidate, type Nudge, collectNudges } from "./nudge";

const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;

export interface MandiFeed {
  date: string | null;
  records: { commodity: string; modalPrice: number }[];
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
    const price = priceForMapping(map, feed.records);
    if (price != null) seen.set(map.key, price);
  }
  const rows: MandiPrice[] = [...seen.entries()].map(([commodity, modalPrice]) => ({
    commodity,
    modalPrice,
    date: feed.date,
    fetchedAt: now,
  }));
  if (rows.length) await db.mandiPrices.bulkPut(rows);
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

/** Build the current list of nudges from the cache + baselines. */
export async function getNudges(): Promise<Nudge[]> {
  const settings = await getSettings();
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
  return collectNudges(candidates, threshold);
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
  await syncBaselines(now);
  await db.settings.update("singleton", { mandiLastFetchAt: now });
  return { ran: true };
}

export { ymd };
