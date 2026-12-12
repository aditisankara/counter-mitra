// Maps the shop's items to the wholesale commodity they track in the data.gov.in
// (Agmarknet) mandi feed. This is BEST-EFFORT and used only to decide whether a
// price-review nudge can be shown — never to set a price.
//
// Why match tokens instead of exact commodity names? Agmarknet's `commodity`
// field spells things inconsistently (e.g. "Arhar (Tur/Red Gram)(Whole)",
// "Bhindi(Ladies Finger)"), and the spelling drifts. So each item carries a
// canonical `key` plus lowercase substring tokens; we match a feed row to an item
// when the row's commodity contains any of that item's tokens.
//
// Items NOT listed here (branded/packaged goods, or the owner's custom items that
// don't match by name) simply never nudge. That's intended.

/** Default % rise in the wholesale price that triggers a review nudge. */
export const DEFAULT_MANDI_THRESHOLD_PCT = 7;

export interface CommodityMap {
  /** Canonical key we cache the wholesale price under. */
  key: string;
  /** Lowercase substrings; a feed commodity matches if it contains any of these. */
  match: string[];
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
  Salt: { key: "salt", match: ["salt"] },
  // Flours track their grain's wholesale rate (close enough for a review nudge).
  "Wheat flour": { key: "wheat", match: ["wheat"] },
  "Gram flour": { key: "bengal-gram", match: ["bengal gram", "gram dal", "chana"] },

  // Rice grades all track the wholesale "Rice"/"Paddy" rate.
  "Basmati rice": { key: "rice", match: ["rice", "paddy", "dhan"] },
  "Sona Masoori rice": { key: "rice", match: ["rice", "paddy", "dhan"] },
  "Idli rice": { key: "rice", match: ["rice", "paddy", "dhan"] },

  // Dals.
  "Toor dal": { key: "tur", match: ["arhar", "tur", "red gram"] },
  "Moong dal": { key: "moong", match: ["moong", "green gram"] },
  "Chana dal": { key: "chana", match: ["bengal gram", "gram dal", "chana"] },
  "Urad dal": { key: "urad", match: ["black gram", "urd", "urad"] },
  "Masoor dal": { key: "masoor", match: ["masur", "masoor", "lentil"] },

  // Edible oils (track the oilseed/oil wholesale rate).
  "Mustard oil": { key: "mustard-oil", match: ["mustard oil", "mustard"] },
  "Sunflower oil": { key: "sunflower-oil", match: ["sunflower"] },
  Ghee: { key: "ghee", match: ["ghee"] },

  // Perishables — these move the most, so the nudge matters most here.
  Onion: { key: "onion", match: ["onion"] },
  Potato: { key: "potato", match: ["potato"] },
  Tomato: { key: "tomato", match: ["tomato"] },
  Garlic: { key: "garlic", match: ["garlic"] },
  Ginger: { key: "ginger", match: ["ginger"] },

  // Common spices that do trade in mandis.
  "Turmeric powder": { key: "turmeric", match: ["turmeric"] },
  "Red chilli powder": { key: "chilli", match: ["chilli", "chillies", "chilly"] },
  "Cumin seeds": { key: "cumin", match: ["cummin", "cumin", "jeera"] },
  "Coriander powder": { key: "coriander", match: ["coriander", "dhaniya"] },
};

/** Normalise a commodity string for substring matching. */
export function normalizeCommodity(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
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
    if (m.match.some((tok) => c.includes(tok))) return m.key;
  }
  return null;
}

/** The commodity mapping for an item name, or null if it isn't tracked. */
export function commodityForItem(itemName: string): CommodityMap | null {
  return COMMODITY_BY_ITEM[itemName] ?? null;
}

/**
 * Given the feed's per-commodity rows, pick the wholesale price for one mapping.
 * Returns the first row whose (normalised) commodity contains a match token.
 */
export function priceForMapping(
  map: CommodityMap,
  records: { commodity: string; modalPrice: number }[],
): number | null {
  for (const r of records) {
    const c = normalizeCommodity(r.commodity);
    if (map.match.some((tok) => c.includes(tok))) {
      return r.modalPrice;
    }
  }
  return null;
}
