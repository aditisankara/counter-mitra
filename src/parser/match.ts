import type { BaseUnit, Item } from "../db/types";
import { OTHER_THINGS } from "../lang/otherThings";
import type { LangPack } from "../lang/types";
import { phraseSimilarity, samePhrase, wholePhrase } from "./fuzzy";
import { normalize } from "./normalize";

/** How far below the top score another candidate can be and still be offered. */
const MULTIPLE_MARGIN = 0.08;
/** Most "did you mean" choices to offer when nothing matched for certain. */
const MAX_GUESSES = 4;

/** Real words for other things, so "ಸೋಪು" (soap) is not a misspelt "ಸೋಂಪು" (saunf). */
const OTHER = new Set(
  Object.values(OTHER_THINGS).join(",").split(",").map((w) => normalize(w, { digitMap: {} } as LangPack)).filter((w) => w && !w.includes(" ")),
);

export interface IndexedItem {
  id: number;
  name: string;
  variantGroup: string | null;
  baseUnit: BaseUnit;
  /** Normalised name + aliases. */
  terms: string[];
}

export interface Candidate {
  id: number;
  name: string;
  variantGroup: string | null;
  baseUnit: BaseUnit;
  /** Best alias similarity, 0..1. */
  confidence: number;
  /** The words are surely this item's name, not just spelled like it. */
  certain: boolean;
}

export interface MatchResult {
  /** Ranked candidates at or above threshold (best first). */
  candidates: Candidate[];
  /** The single best, or null if nothing cleared the threshold. */
  best: Candidate | null;
  /** True when several plausible items should be offered as buttons. */
  multiple: boolean;
  /**
   * False when the candidates only LOOK like what was said (bhindi ~ chini).
   * Callers must ask a person before using them, and never state a price.
   */
  certain: boolean;
}

/** Pre-normalise items once; reuse across many lookups. */
export function buildMatchIndex(items: Item[], pack: LangPack): IndexedItem[] {
  return items
    .filter((it) => it.id != null)
    .map((it) => ({
      id: it.id as number,
      name: it.name,
      variantGroup: it.variantGroup ?? null,
      baseUnit: it.baseUnit,
      terms: [it.name, ...it.aliases].map((t) => normalize(t, pack)).filter(Boolean),
    }));
}

/**
 * Match normalised `itemText` against the index, in four levels:
 *  - whole: the words are the item's full name -> rules out partial matches, so
 *    "atta" is wheat flour even though besan is also called "chane ka atta".
 *  - certain: the words are the item's name (allowing for spelling) -> answer.
 *  - close: similar spelling only -> `certain: false`, so the caller asks first.
 *  - neither (below `threshold`): no candidates.
 */
export function matchItem(
  itemText: string,
  index: IndexedItem[],
  threshold: number,
): MatchResult {
  const query = itemText.trim();
  if (!query) return { candidates: [], best: null, multiple: false, certain: false };

  // Unless this shop does sell it, such a word must match letter for letter.
  const other = query.split(" ").some((w) => OTHER.has(w) && !index.some((it) => it.terms.some((t) => t.split(" ").includes(w))));
  const whole = new Set<number>();
  const scored: Candidate[] = index
    .map((it) => {
      let score = 0;
      let certain = false;
      for (const term of it.terms) {
        const full = other ? query === term : wholePhrase(query, term);
        if (full) whole.add(it.id);
        const sure = full || (!other && samePhrase(query, term));
        const s = sure ? Math.max(0.9, phraseSimilarity(query, term)) : phraseSimilarity(query, term);
        if (sure) certain = true;
        if (s > score) score = s;
      }
      return {
        id: it.id,
        name: it.name,
        variantGroup: it.variantGroup,
        baseUnit: it.baseUnit,
        confidence: score,
        certain,
      };
    })
    .sort((a, b) => b.confidence - a.confidence);

  // One certain match rules out every lookalike.
  const sure = whole.size > 0 ? scored.filter((c) => whole.has(c.id)) : scored.filter((c) => c.certain);
  const above = sure.length > 0 ? sure : scored.filter((c) => c.confidence >= threshold);
  if (above.length === 0) return { candidates: [], best: null, multiple: false, certain: false };

  const top = above[0];
  // Offer every candidate close to the top; that's where "which oil / which rice"
  // choices come from (generic alias like "tel"/"chawal" hits several items).
  const close = above.filter((c) => c.confidence >= top.confidence - MULTIPLE_MARGIN);
  const near = top.certain ? close : close.slice(0, MAX_GUESSES);
  const multiple = near.length >= 2;

  return {
    candidates: multiple ? near : [top],
    best: multiple ? null : top,
    multiple,
    certain: top.certain,
  };
}
