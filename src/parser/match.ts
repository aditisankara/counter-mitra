import type { BaseUnit, Item } from "../db/types";
import type { LangPack } from "../lang/types";
import { phraseSimilarity } from "./fuzzy";
import { normalize } from "./normalize";

/** How far below the top score another candidate can be and still be offered. */
const MULTIPLE_MARGIN = 0.08;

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
}

export interface MatchResult {
  /** Ranked candidates at or above threshold (best first). */
  candidates: Candidate[];
  /** The single best, or null if nothing cleared the threshold. */
  best: Candidate | null;
  /** True when several plausible items should be offered as buttons. */
  multiple: boolean;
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
 * Fuzzy-match normalised `itemText` against the index. Never guesses: anything
 * below `threshold` is dropped, and an empty itemText yields no candidates.
 */
export function matchItem(
  itemText: string,
  index: IndexedItem[],
  threshold: number,
): MatchResult {
  const query = itemText.trim();
  if (!query) return { candidates: [], best: null, multiple: false };

  const scored: Candidate[] = index
    .map((it) => {
      let score = 0;
      for (const term of it.terms) {
        const s = phraseSimilarity(query, term);
        if (s > score) score = s;
      }
      return {
        id: it.id,
        name: it.name,
        variantGroup: it.variantGroup,
        baseUnit: it.baseUnit,
        confidence: score,
      };
    })
    .sort((a, b) => b.confidence - a.confidence);

  const above = scored.filter((c) => c.confidence >= threshold);
  if (above.length === 0) return { candidates: [], best: null, multiple: false };

  const top = above[0];
  // Offer every candidate close to the top; that's where "which oil / which rice"
  // choices come from (generic alias like "tel"/"chawal" hits several items).
  const near = above.filter((c) => c.confidence >= top.confidence - MULTIPLE_MARGIN);
  const multiple = near.length >= 2;

  return {
    candidates: multiple ? near : [top],
    best: multiple ? null : top,
    multiple,
  };
}
