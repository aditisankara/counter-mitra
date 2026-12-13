import type { LangPack } from "../lang/types";
import { transliterate } from "./translit";

const SIGNS: Record<string, string> = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8" };

/**
 * Numbers the way speech services write them, as plain decimals: "1/2", "½", "1 1/2",
 * "1-1/2", "1,000", ".5", "१/२". Must run before punctuation is dropped: "1/2 kg"
 * once became "1 2 kg", and the shop was quoted the price of three.
 */
export function plainNumbers(text: string): string {
  const part = (a: string, b: string) => Math.round((Number(a) / Number(b)) * 1000) / 1000;
  return text
    .replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x966)).replace(/[೦-೯]/g, (c) => String(c.charCodeAt(0) - 0xce6))
    .replace(/[½¼¾⅓⅔⅛⅜⅝⅞]/g, (c) => ` ${SIGNS[c]} `).replace(/⁄/g, "/")
    .replace(/(?<![\d,.])\d{1,3}(?:,\d{2,3})*,\d{3}(?![\d,])/g, (n) => n.replace(/,/g, ""))
    // "1 1/2" and "1-1/2", then "1/2" alone. Only real fractions: not a date, not "48/-".
    .replace(/(?<![\d./])(\d{1,3})(?:\s+|\s*-\s*)([1-7])\s*\/\s*([2348])(?![\d/])/g, (all, n, a, b) => (Number(a) < Number(b) ? ` ${Number(n) + part(a, b)} ` : all))
    .replace(/(?<![\d./])([1-7])\s*\/\s*([2348])(?![\d/])/g, (all, a, b) => (Number(a) < Number(b) ? ` ${part(a, b)} ` : all))
    .replace(/(^|[^\d.])\.(?=\d)/g, (_, before) => `${before}0.`);
}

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
  let s = plainNumbers(text.toLowerCase());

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
