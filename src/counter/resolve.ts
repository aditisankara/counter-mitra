import type { Item, LookupOutcome } from "../db/types";
import type { LangPack } from "../lang/types";
import type { ParseResult } from "../parser";
import { computeLookupRupees, roundRupees } from "../parser";

export interface Resolved {
  outcome: LookupOutcome;
  /** Single matched item (answered), or the tapped item. */
  item: Item | null;
  /** For `multiple`: the items to offer as buttons. */
  candidates: Item[];
  /**
   * For `unknown`: items that only sound similar. Offer them as a question;
   * they carry no price until a person says yes.
   */
  guesses?: Item[];
  /** Price in rupees (answered/tap), from the item's stored price only. */
  priceRupees: number | null;
  quantityInBase: number | null;
  /** Human label like "0.25 kg", or null for a per-unit price. */
  quantityLabel: string | null;
  /** Phrase to speak AND show. */
  phrase: string;
  /** Item name in the reply language (its native-script alias), else item.name. */
  displayName?: string;
  /**
   * Set when the price is still a starter estimate the owner has not checked:
   * shown under the price and said after it, every time.
   */
  unchecked?: string;
}

// Unicode block per language, used to pick an item's native-script alias.
const SCRIPT_RE: Record<string, RegExp> = {
  kn: /[ಀ-೿]/,
  hi: /[ऀ-ॿ]/,
  ta: /[஀-௿]/,
  te: /[ఀ-౿]/,
};

/** The item's name in `langCode`'s script (from its aliases), or the English name. */
export function localizedName(item: Item, langCode: string): string {
  const re = SCRIPT_RE[langCode];
  if (re) {
    const match = item.aliases.find((a) => re.test(a));
    if (match) return match;
  }
  return item.name;
}

/** Fill {item} {price} {unit} placeholders in a pack phrase. */
export function fillPhrase(
  template: string,
  vars: { item?: string; price?: number | string; unit?: string },
): string {
  return template
    .replace(/\{item\}/g, vars.item ?? "")
    .replace(/\{price\}/g, vars.price == null ? "" : String(vars.price))
    .replace(/\{unit\}/g, vars.unit ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function byId(items: Item[]): Map<number, Item> {
  const m = new Map<number, Item>();
  for (const it of items) if (it.id != null) m.set(it.id, it);
  return m;
}

/**
 * Turn a parsed transcript into a spoken/shown answer. Prices come ONLY from
 * each item's stored pricePerUnit — never invented.
 */
export function resolveLookup(
  parse: ParseResult,
  items: Item[],
  pack: LangPack,
  langCode = "en",
): Resolved {
  const map = byId(items);
  const base: Resolved = {
    outcome: "unknown", item: null, candidates: [], priceRupees: null,
    quantityInBase: null, quantityLabel: null, phrase: pack.phrases.unknown,
  };

  // Similar spelling only (bhindi ~ chini): not an answer, just a question to ask.
  if (parse.kind === "lookup" && !parse.certain) {
    const guesses = parse.candidates.map((c) => map.get(c.id)).filter((x): x is Item => x != null);
    return { ...base, guesses };
  }

  // Several options -> ask which (oil brands, rice grades).
  if (parse.multiple) {
    const candidates = parse.candidates
      .map((c) => map.get(c.id))
      .filter((x): x is Item => x != null);
    return { ...base, outcome: "multiple", candidates, phrase: pack.phrases.chooseVariant };
  }

  // A confident single lookup -> compute the price.
  if (parse.kind === "lookup" && parse.matched) {
    const item = map.get(parse.matched.id);
    if (!item) return base;
    return resolveForItem(item, parse.quantity, parse.unit, parse.quantityInBase, pack, "answered", langCode);
  }

  // Anything else (unknown item, or a non-lookup heard at the counter) -> unknown.
  return base;
}

/** Resolve a specific item (shared by lookups, variant picks, and tap grid). */
export function resolveForItem(
  item: Item,
  quantity: number | null,
  unit: string | null,
  quantityInBase: number | null,
  pack: LangPack,
  outcome: LookupOutcome,
  langCode = "en",
): Resolved {
  const name = localizedName(item, langCode);
  const hasQty = quantityInBase != null;
  const price = hasQty
    ? computeLookupRupees(item.pricePerUnit, quantityInBase)
    : roundRupees(item.pricePerUnit);
  const quantityLabel = hasQty
    ? `${quantity}${unit ? ` ${unit}` : ` ${item.baseUnit}`}`
    : null;
  const phrase = hasQty
    ? fillPhrase(pack.phrases.price, { item: name, price })
    : fillPhrase(pack.phrases.perUnit, { item: name, price, unit: item.baseUnit });
  return {
    outcome, item, displayName: name, candidates: [], priceRupees: price,
    quantityInBase: quantityInBase ?? null, quantityLabel, phrase,
    ...(item.confirmed === false ? { unchecked: pack.phrases.unchecked } : {}),
  };
}

/** Tap-grid pick: always the per-unit price (offline, no quantity). */
export function resolveTap(item: Item, pack: LangPack, langCode = "en"): Resolved {
  return resolveForItem(item, null, null, null, pack, "tap", langCode);
}

/** A repeat of the same normalised query within 10s counts as a retry. */
export function isRetry(
  prevNormalized: string | null,
  prevAt: number | null,
  current: { normalized: string; at: number },
): boolean {
  if (!prevNormalized || prevAt == null) return false;
  return (
    prevNormalized === current.normalized && current.at - prevAt <= 10_000
  );
}
