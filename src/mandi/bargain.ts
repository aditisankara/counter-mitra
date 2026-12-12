// Pure: the supplier bargaining number. Today's wholesale modal expressed as
// ₹/kg (modal ÷ 100, since Agmarknet quotes ₹/quintal), so the owner knows the
// floor a supplier is buying at and doesn't overpay. Advisory only — wholesale is
// not retail; it never sets a price.

import type { MandiMarketPrice } from "../db/types";

export interface Bargain {
  /** Wholesale ₹/kg (modal ÷ 100), one decimal. */
  perKg: number;
  /** The modal ₹/quintal the number is based on. */
  perQuintal: number;
  /** Which market / basis the number came from. */
  market: string;
  /** Feed date (YYYY-MM-DD) or null. */
  date: string | null;
  /** "own" = the owner's own market row; "average" = mean across the area. */
  basis: "own" | "average";
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function latestDate(rows: MandiMarketPrice[]): string | null {
  let d: string | null = null;
  for (const r of rows) if (r.date && (!d || r.date > d)) d = r.date;
  return d;
}

/**
 * Bargaining number for one commodity's market rows (already filtered to a single
 * commodity key). Prefers the owner's own market when set and present; otherwise
 * the mean modal across the area. Returns null when there's no usable row.
 */
export function bargainNumber(
  rows: MandiMarketPrice[],
  ownMarket?: string | null,
): Bargain | null {
  const valid = rows.filter((r) => r.modal > 0);
  if (!valid.length) return null;

  const own = ownMarket
    ? valid.find((r) => r.market.toLowerCase() === ownMarket.trim().toLowerCase())
    : undefined;
  if (own) {
    return {
      perQuintal: own.modal,
      perKg: round1(own.modal / 100),
      market: own.market,
      date: own.date,
      basis: "own",
    };
  }

  const mean = Math.round(valid.reduce((s, r) => s + r.modal, 0) / valid.length);
  return {
    perQuintal: mean,
    perKg: round1(mean / 100),
    market: "mandi average",
    date: latestDate(valid),
    basis: "average",
  };
}
