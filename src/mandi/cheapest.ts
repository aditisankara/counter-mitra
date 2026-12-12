// Pure: cheapest nearby mandi. Across the cached market rows for one commodity,
// find the market with the lowest modal and (if the owner's own market is known)
// how much cheaper it is per kg. "Nearby" is whatever markets were fetched — the
// feed has no geography, so the owner's area/district choice defines the scope.
// Advisory only; it never sets a price.

import type { MandiMarketPrice } from "../db/types";

export interface Cheapest {
  market: string;
  district: string;
  /** Cheapest market's wholesale ₹/kg. */
  perKg: number;
  perQuintal: number;
  /** ₹/kg cheaper than the owner's own market; null if own market unknown; 0 if they are cheapest. */
  deltaVsOwnPerKg: number | null;
  date: string | null;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Cheapest market for one commodity's rows (already filtered to a single key).
 * Needs at least two markets to be worth showing a comparison, but returns the
 * single market too (deltaVsOwnPerKg may be 0/null). Returns null with no rows.
 */
export function cheapestMarket(
  rows: MandiMarketPrice[],
  ownMarket?: string | null,
): Cheapest | null {
  const valid = rows.filter((r) => r.modal > 0);
  if (!valid.length) return null;

  const cheapest = valid.reduce((a, b) => (b.modal < a.modal ? b : a));

  let delta: number | null = null;
  if (ownMarket) {
    const own = valid.find((r) => r.market.toLowerCase() === ownMarket.trim().toLowerCase());
    if (own) delta = round1((own.modal - cheapest.modal) / 100);
  }

  return {
    market: cheapest.market,
    district: cheapest.district,
    perKg: round1(cheapest.modal / 100),
    perQuintal: cheapest.modal,
    deltaVsOwnPerKg: delta,
    date: cheapest.date,
  };
}
