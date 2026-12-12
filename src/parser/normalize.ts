import type { LangPack } from "../lang/types";
import { transliterate } from "./translit";

/**
 * Normalise a transcript (or an alias) to a comparable form:
 *  1. lowercase
 *  2. native digits -> ASCII (pack.digitMap)
 *  3. Devanagari -> Latin (best-effort transliteration)
 *  4. strip combining marks (accents)
 *  5. drop punctuation (keep letters, digits, spaces, and '.' inside numbers)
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

  // Strip Latin combining diacritics (é -> e), leaving Indic marks intact.
  s = s.normalize("NFKD").replace(/[̀-ͯ]/g, "");

  // Keep letters, digits, combining marks (Indic matras/viramas) and decimal
  // points of ANY script; drop punctuation. This keeps the parser script-aware:
  // Devanagari is romanised above, while Kannada/Tamil/etc. survive as native
  // script and match native-script aliases directly.
  s = s.replace(/[^\p{L}\p{N}\p{M}.\s]/gu, " ");
  // A dot is only meaningful inside a number: "1.5 kg" but not "idli rava."
  s = s.replace(/(?<!\d)\.|\.(?!\d)/g, " ");

  // Collapse spaces.
  return s.replace(/\s+/g, " ").trim();
}

/** Split a normalised string into word tokens. */
export function tokenize(normalized: string): string[] {
  return normalized.split(/\s+/).filter(Boolean);
}
