// Pure nudge logic — no DB, no network, so it's easy to test.
//
// The whole feature runs on RELATIVE change only: the mandi feed is wholesale
// (₹/quintal) and the shop price is retail, so we never compare their absolute
// values — only how much the wholesale rate has moved since the owner last set
// the retail price (the "baseline"). Flag-only: we suggest a review, never a price.

import type { Item } from "../db/types";

export interface Baseline {
  /** Canonical commodity key (see commodities.ts). */
  commodity: string;
  /** Wholesale price when this baseline was anchored (₹/quintal). */
  baselinePrice: number;
  /** Feed date the baseline came from (YYYY-MM-DD), for display. */
  baselineDate: string | null;
  /** When we anchored it (epoch ms). */
  anchoredAt: number;
}

export interface NudgeCandidate {
  itemId: number;
  itemName: string;
  /** The owner's current retail price (shown in the nudge text, not compared). */
  retailPrice: number;
  /** Epoch ms the owner last set the retail price. */
  retailUpdatedAt: number;
  baseline: Baseline;
  /** Latest wholesale price (₹/quintal) for the item's commodity. */
  currentWholesale: number | null;
  /** Latest feed date (YYYY-MM-DD). */
  currentDate: string | null;
}

export interface Nudge {
  itemId: number;
  itemName: string;
  retailPrice: number;
  /** Whole-number % the wholesale rate has risen since the baseline. */
  pctUp: number;
  baselineDate: string | null;
  currentDate: string | null;
  /** From the server's check only: the price with the same rise, and whose rate it is. */
  suggested?: number;
  market?: string;
  /** A labelled local-only demo alert; never derived from or written to live data. */
  simulated?: boolean;
}

/** Percentage change from baseline to current. Positive = risen. */
export function pctChange(baseline: number, current: number): number {
  if (!(baseline > 0)) return 0;
  return ((current - baseline) / baseline) * 100;
}

/**
 * Should this item be flagged? Only when the wholesale rate has risen by at least
 * the threshold since the baseline. We only nudge on RISES (a drop isn't urgent —
 * the owner loses nothing by leaving the price). A price edit after the baseline
 * was anchored means the baseline is stale and should be re-anchored, not nudged
 * (callers handle that); here we treat a later edit as "no nudge".
 */
export function shouldNudge(c: NudgeCandidate, thresholdPct: number): boolean {
  if (c.currentWholesale == null) return false;
  if (!(c.baseline.baselinePrice > 0) || !(c.currentWholesale > 0)) return false;
  if (c.retailUpdatedAt > c.baseline.anchoredAt) return false; // baseline stale
  return pctChange(c.baseline.baselinePrice, c.currentWholesale) >= thresholdPct;
}

/** Build a Nudge for a candidate, or null if it shouldn't be nudged. */
export function toNudge(c: NudgeCandidate, thresholdPct: number): Nudge | null {
  if (!shouldNudge(c, thresholdPct)) return null;
  return {
    itemId: c.itemId,
    itemName: c.itemName,
    retailPrice: c.retailPrice,
    pctUp: Math.round(pctChange(c.baseline.baselinePrice, c.currentWholesale as number)),
    baselineDate: c.baseline.baselineDate,
    currentDate: c.currentDate,
  };
}

/** Collect all nudges from a set of candidates, biggest rise first. */
export function collectNudges(cands: NudgeCandidate[], thresholdPct: number): Nudge[] {
  return cands
    .map((c) => toNudge(c, thresholdPct))
    .filter((n): n is Nudge => n !== null)
    .sort((a, b) => b.pctUp - a.pctUp);
}

/**
 * A local-only alert for the hackathon walkthrough. It is deliberately marked
 * simulated and never creates mandi cache/history rows or masquerades as live data.
 */
export function makeSimulatedPriceAlert(
  items: Pick<Item, "id" | "name" | "pricePerUnit">[],
  now = Date.now(),
): Nudge | null {
  const onion = items.find((item) => item.id != null && item.name.toLocaleLowerCase() === "onion");
  if (!onion?.id) return null;
  const date = (value: number) => new Date(value).toISOString().slice(0, 10);
  return {
    itemId: onion.id,
    itemName: onion.name,
    retailPrice: onion.pricePerUnit,
    pctUp: 18,
    baselineDate: date(now - 7 * 24 * 60 * 60 * 1000),
    currentDate: date(now),
    suggested: Math.round(onion.pricePerUnit * 1.18),
    market: "Karnataka APMC",
    simulated: true,
  };
}

/** Human-readable nudge line for Owner mode. */
export function nudgeMessage(n: Nudge): string {
  const when = n.baselineDate ? ` since you last set ₹${n.retailPrice} on ${n.baselineDate}` : "";
  return `${n.itemName}: mandi rate is up ~${n.pctUp}%${when}. Consider reviewing your price.`;
}
