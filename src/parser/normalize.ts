import type { LangPack } from "../lang/types";
import { transliterate } from "./translit";

/**
 * Normalise a transcript (or an alias) to a comparable form:
 *  1. lowercase
 *  2. native digits -> ASCII (pack.digitMap)
 *  3. Devanagari -> Latin (best-effort transliteration)
 *  4. strip combining marks (accents)
 *  5. drop punctuation (keep letters, digits, '.', spaces)
 *  6. collapse whitespace
 *
 * The SAME function is applied to transcripts and to aliases, so both sides meet
 * in one space. Digits are preserved (digits-first number handling).
 */
export function normalize(text: string, pack: LangPack): string {
  let s = text.toLowerCase();

  // Native digits -> ASCII.
  if (pack.digitMap) {
    s = s.replace(/[^\u0000-\u007F]/g, (ch) => pack.digitMap[ch] ?? ch);
  }

  // Script -> Latin.
  s = transliterate(s);

  // Strip combining diacritics (é -> e, etc.).
  s = s.normalize("NFKD").replace(/[̀-ͯ]/g, "");

  // Keep letters/digits/decimal-point/space; everything else -> space.
  s = s.replace(/[^a-z0-9.\s]/g, " ");

  // Collapse spaces.
  return s.replace(/\s+/g, " ").trim();
}

/** Split a normalised string into word tokens. */
export function tokenize(normalized: string): string[] {
  return normalized.split(/\s+/).filter(Boolean);
}
