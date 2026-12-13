// Maps the shop's items to the wholesale commodity they track in the data.gov.in
// (Agmarknet) mandi feed. This is BEST-EFFORT and used only to decide whether a
// price-review nudge can be shown — never to set a price.
//
// Why match tokens instead of exact commodity names? Agmarknet's `commodity`
// field spells things inconsistently (e.g. "Arhar (Tur/Red Gram)(Whole)",
// "Bhindi(Ladies Finger)"), and the spelling drifts. So each item carries a
// canonical `key` plus lowercase whole-word tokens, best first; we match a feed row
// to an item when the row's commodity contains one of them. Whole words, because
// "tur" (toor dal) is also the start of "turmeric".
//
// Items NOT listed here (branded/packaged goods, or the owner's custom items that
// don't match by name) simply never nudge. That's intended.

/** Default % rise in the wholesale price that triggers a review nudge. */
export const DEFAULT_MANDI_THRESHOLD_PCT = 7;

export interface CommodityMap {
  /** Canonical key we cache the wholesale price under. */
  key: string;
  /** Lowercase words; a feed commodity matches if it contains any of these. Best first. */
  match: string[];
  /** Words that make it a different thing: "sweet potato" is not potato. */
  not?: string[];
}

/**
 * Keyed by the seed item's `name`. Only staples that genuinely trade in mandis
 * are mapped; spices and processed/branded goods are deliberately left out when
 * their wholesale rate wouldn't track the shelf price usefully.
 *
 * The keys mirror src/db/seed.ts item names. Owner-renamed or custom items won't
 * match — acceptable for a best-effort, flag-only feature.
 */
export const COMMODITY_BY_ITEM: Record<string, CommodityMap> = {
  Sugar: { key: "sugar", match: ["sugar"] },
  // Flours track their grain's wholesale rate (close enough for a review nudge).
  "Wheat flour": { key: "wheat", match: ["wheat"] },
  Besan: { key: "bengal-gram", match: ["bengal gram", "gram dal", "chana"] },

  // Rice grades all track the wholesale "Rice"/"Paddy" rate.
  "Sona Masoori regular": { key: "rice", match: ["rice", "paddy", "dhan"] },
  "Sona Masoori premium": { key: "rice", match: ["rice", "paddy", "dhan"] },
  "Sona Masoori old": { key: "rice", match: ["rice", "paddy", "dhan"] },
  Basmati: { key: "rice", match: ["rice", "paddy", "dhan"] },
  "Idli rice": { key: "rice", match: ["rice", "paddy", "dhan"] },
  "Red rice": { key: "rice", match: ["rice", "paddy", "dhan"] },

  // Dals.
  "Toor dal": { key: "tur", match: ["arhar", "tur", "red gram"] },
  "Moong dal": { key: "moong", match: ["moong", "green gram"] },
  "Chana dal": { key: "chana", match: ["bengal gram", "gram dal", "chana"] },
  "Urad split": { key: "urad", match: ["black gram", "urd", "urad"] },
  "Urad whole": { key: "urad", match: ["black gram", "urd", "urad"] },
  "Masoor dal": { key: "masoor", match: ["masur", "masoor", "lentil"] },

  // Perishables — these move the most, so the nudge matters most here.
  Onion: { key: "onion", match: ["onion"], not: ["green"] },
  Potato: { key: "potato", match: ["potato"], not: ["sweet"] },
  Tomato: { key: "tomato", match: ["tomato"] },
  Garlic: { key: "garlic", match: ["garlic"] },
  Ginger: { key: "ginger", match: ["ginger"], not: ["dry", "mango"] },

  // Common spices that do trade in mandis.
  "Turmeric powder": { key: "turmeric", match: ["turmeric"], not: ["raw"] },
  "Red chilli powder": { key: "chilli", match: ["chilli", "chillies", "chilly"], not: ["green", "capsicum"] },
  Jeera: { key: "cumin", match: ["cummin", "cumin", "jeera"] },
  "Coriander powder": { key: "coriander", match: ["coriander", "dhaniya", "corriander"], not: ["leaves"] },
};

/** Names used by the first built-in list, still on phones that have not reset it. */
const OLD_NAMES: Record<string, string> = {
  "Gram flour": "Besan", "Cumin seeds": "Jeera", "Urad dal": "Urad split",
  "Basmati rice": "Basmati", "Sona Masoori rice": "Sona Masoori regular",
};

/** Normalise a commodity string for substring matching. */
export function normalizeCommodity(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

const wordIn = (word: string, text: string) => new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(text);

/** Is this feed commodity the one this mapping tracks? Same rule as server/alerts/core.mjs. */
export function matchesCommodity(map: CommodityMap, commodity: string): boolean {
  const c = normalizeCommodity(commodity);
  return map.match.some((w) => wordIn(w, c)) && !(map.not ?? []).some((w) => wordIn(w, c));
}

/**
 * The distinct commodity mappings (deduped by key), in declaration order. Used to
 * turn a feed row's commodity string into our canonical key. Order matters only
 * where match tokens overlap (e.g. chana vs bengal-gram share tokens) — first wins,
 * which is fine for a best-effort, flag-only/advisory feature.
 */
export const COMMODITY_MAPS: CommodityMap[] = (() => {
  const seen = new Set<string>();
  const out: CommodityMap[] = [];
  for (const m of Object.values(COMMODITY_BY_ITEM)) {
    if (seen.has(m.key)) continue;
    seen.add(m.key);
    out.push(m);
  }
  return out;
})();

/** Canonical key for a feed commodity string, or null if we don't track it. */
export function keyForCommodity(commodity: string): string | null {
  const c = normalizeCommodity(commodity);
  for (const m of COMMODITY_MAPS) {
    if (matchesCommodity(m, c)) return m.key;
  }
  return null;
}

/** The commodity mapping for an item name, or null if it isn't tracked. */
export function commodityForItem(itemName: string): CommodityMap | null {
  return COMMODITY_BY_ITEM[OLD_NAMES[itemName] ?? itemName] ?? null;
}

/**
 * Given the feed's per-commodity rows, pick the wholesale price for one mapping.
 * The best token that has a row wins, so
 * rice is preferred over paddy.
 */
export function priceForMapping(
  map: CommodityMap,
  records: { commodity: string; modalPrice: number; date?: string | null; observationCount?: number; basis?: string }[],
): number | null {
  return recordForMapping(map, records)?.modalPrice ?? null;
}

/** Same selection as priceForMapping, retaining provenance for display/cache. */
export function recordForMapping(
  map: CommodityMap,
  records: { commodity: string; modalPrice: number; date?: string | null; observationCount?: number; basis?: string }[],
): { commodity: string; modalPrice: number; date?: string | null; observationCount?: number; basis?: string } | null {
  const rows = records.filter((r) => matchesCommodity(map, r.commodity));
  for (const word of map.match) {
    const r = rows.find((x) => wordIn(word, normalizeCommodity(x.commodity)));
    if (r) return r;
  }
  return null;
}
