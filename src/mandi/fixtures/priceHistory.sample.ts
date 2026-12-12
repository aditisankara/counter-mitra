// DEMO SEED DATA — NOT real mandi history.
//
// "Good time to buy" needs multiple weeks of daily wholesale prices, but the live
// feed is today-only, so real history only builds up over days of use. For a demo
// this generates ~30 days of plausible daily modal (₹/quintal) per tracked
// commodity, ending today, with a deterministic gentle wave + a recent tilt so the
// verdicts vary (some "low", some "high", some "normal"). Loaded only when the
// history table is empty; live accrual then keeps it current.

import type { MandiPricePoint } from "../../db/types";
import { COMMODITY_MAPS } from "../commodities";

/** Plausible wholesale ₹/quintal per commodity key; others fall back to DEFAULT. */
const BASE: Record<string, number> = {
  onion: 2500,
  potato: 1500,
  tomato: 2200,
  garlic: 9000,
  ginger: 8000,
  tur: 7000,
  moong: 8500,
  chana: 5500,
  "bengal-gram": 5500,
  urad: 9000,
  masoor: 6000,
  rice: 3200,
  wheat: 2600,
  sugar: 4200,
  salt: 2000,
  turmeric: 14000,
  chilli: 20000,
  cumin: 45000,
  coriander: 12000,
  "mustard-oil": 13000,
  "sunflower-oil": 12000,
  ghee: 55000,
};
const DEFAULT_BASE = 3000;

const DAY_MS = 24 * 60 * 60 * 1000;

function ymd(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Deterministic phase in [0, 2π) from a key, so the series is stable per build. */
function phaseFor(key: string): number {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return ((h % 1000) / 1000) * Math.PI * 2;
}

/**
 * ~`days` of daily points per tracked commodity, ending at `now`. The recent-days
 * tilt (down / up / flat, chosen deterministically per commodity) gives a realistic
 * spread of "stock up now" / "hold off" / "normal" verdicts for the demo.
 */
export function samplePriceHistory(now = Date.now(), days = 30): MandiPricePoint[] {
  const out: MandiPricePoint[] = [];
  for (const m of COMMODITY_MAPS) {
    const base = BASE[m.key] ?? DEFAULT_BASE;
    const phase = phaseFor(m.key);
    const kind = Math.floor((phase / (2 * Math.PI)) * 3) % 3; // 0 down, 1 up, 2 flat
    for (let i = days - 1; i >= 0; i--) {
      const t = days - 1 - i; // 0..days-1, increasing with time
      const wave = 0.1 * Math.sin(t / 4 + phase);
      const tilt = i <= 2 ? (kind === 0 ? -0.09 : kind === 1 ? 0.09 : 0) : 0;
      out.push({
        commodity: m.key,
        modal: Math.max(1, Math.round(base * (1 + wave + tilt))),
        date: ymd(now - i * DAY_MS),
        fetchedAt: now,
        source: "demo",
      });
    }
  }
  return out;
}
