import type { CanonicalUnit, LangPack } from "../lang/types";
import { normalize } from "./normalize";

/**
 * Pack word-lists with their KEYS normalised the same way transcripts are, so a
 * Devanagari key like "ग्राम" or "किलो" is matched after transliteration too.
 * Build once per pack and reuse.
 */
export interface Lexicon {
  numberWords: Record<string, number>;
  fractionWords: Record<string, number>;
  unitWords: Record<string, CanonicalUnit>;
}

function remapNumber<T>(
  src: Record<string, T>,
  pack: LangPack,
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(src)) {
    const nk = normalize(k, pack);
    if (nk) out[nk] = v;
  }
  return out;
}

export function buildLexicon(pack: LangPack): Lexicon {
  return {
    numberWords: remapNumber(pack.numberWords, pack),
    fractionWords: remapNumber(pack.fractionWords, pack),
    unitWords: remapNumber(pack.unitWords, pack),
  };
}
