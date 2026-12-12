import type { CanonicalUnit, LangPack } from "../lang/types";
import { normalize, tokenize } from "./normalize";
import {
  combineQuantity,
  extractNumeric,
  toBaseQuantity,
} from "./numbers";
import { type Candidate, type IndexedItem, matchItem } from "./match";
import { foldSpelling } from "./fuzzy";
import { buildLexicon, type Lexicon } from "./lexicon";
import { roundRupees } from "./pricing";

export type ParseKind = "lookup" | "update" | "confirm" | "cancel" | "unknown";

export interface ParseResult {
  kind: ParseKind;
  raw: string;
  normalized: string;
  /** Cleaned text used for item matching (stopwords/cues removed). */
  itemText: string | null;
  candidates: Candidate[];
  /** Single best match, or null (unknown / several options). Check `certain`. */
  matched: Candidate | null;
  /** Several plausible items -> ask which (oil brands, rice grades). */
  multiple: boolean;
  /** False = the match only looks similar. Ask a person before using it. */
  certain: boolean;
  /** Quantity as spoken (0.25, 2, 500…), or null for per-unit. */
  quantity: number | null;
  unit: CanonicalUnit | null;
  /** Quantity converted to the matched item's base unit (null if unmatched). */
  quantityInBase: number | null;
  /** Spoken price for updates, rounded rupees (never used for lookups). */
  price: number | null;
  /** Top item-match confidence, 0..1. */
  confidence: number;
}

export interface ParseContext {
  pack: LangPack;
  index: IndexedItem[];
  threshold: number;
}

// VERIFY: common Hindi+English filler/query words stripped before item matching.
const STOPWORDS = new Set([
  "the", "a", "an", "of", "for", "please", "give", "me", "how", "much", "is",
  "are", "what", "price", "rate", "cost", "per", "and", "now", "set", "to", "be",
  "ka", "ki", "ke", "kitna", "kitne", "kitni", "kya", "hai", "hain", "bhav",
  "daam", "dam", "de", "dena", "chahiye", "bhaiya", "bhai", "na", "zara", "thoda",
]);

const CURRENCY = new Set([
  "rupees", "rupee", "rupaye", "rupaiya", "rupya", "rupay", "rs", "inr",
  "paisa", "paise",
]);

function padded(s: string): string {
  return ` ${s} `;
}

/** Build a set of single-word cues, dropping any that are numbers/units. */
function cueTokens(words: string[], pack: LangPack, lex: Lexicon): Set<string> {
  const set = new Set<string>();
  for (const w of words) {
    for (const tok of tokenize(normalize(w, pack))) {
      if (tok in lex.numberWords || tok in lex.unitWords) continue;
      set.add(tok);
    }
  }
  return set;
}

/**
 * Some names contain a word that is also a unit or fraction: "green GRAM",
 * "hesaru KAALU" (kaalu = quarter). Join such a pair into one word so the number
 * reader leaves it alone. A pair that starts with a number ("500 gram") never is.
 */
function joinNameUnits(tokens: string[], index: IndexedItem[], lex: Lexicon): string[] {
  const special = (t: string) => t in lex.unitWords || t in lex.fractionWords;
  const number = (t: string | undefined) => t !== undefined && (/^\d/.test(t) || t in lex.numberWords || t in lex.fractionWords);
  if (!tokens.some(special)) return tokens;
  const isName = (a: string, b: string) => {
    const pair = `${foldSpelling(a)} ${foldSpelling(b)}`;
    return index.some((it) => it.terms.some((t) => t.split(" ").map(foldSpelling).join(" ") === pair));
  };
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const [a, b] = [tokens[i], tokens[i + 1]];
    const joins = b !== undefined && (special(b) ? !number(a) && !special(a) : special(a) && !number(tokens[i - 1]));
    if (joins && isName(a, b)) { out.push(a + b); i++; } else out.push(a);
  }
  return out;
}

export function parse(raw: string, ctx: ParseContext): ParseResult {
  const { pack, index, threshold } = ctx;
  const normalized = normalize(raw, pack);
  const tokens = tokenize(normalized);

  const empty: ParseResult = {
    kind: "unknown", raw, normalized, itemText: null, candidates: [],
    matched: null, multiple: false, certain: false, quantity: null, unit: null,
    quantityInBase: null, price: null, confidence: 0,
  };
  if (tokens.length === 0) return empty;

  const lex = buildLexicon(pack);
  const yesSet = cueTokens(pack.yesWords, pack, lex);
  const cancelSet = cueTokens([...pack.cancelWords, ...pack.noWords], pack, lex);
  const hasNumberToken = tokens.some(
    (t) => /^\d/.test(t) || t in lex.numberWords,
  );

  // confirm / cancel: short utterances dominated by those words.
  if (tokens.length <= 3 && tokens.some((t) => cancelSet.has(t))) {
    return { ...empty, kind: "cancel" };
  }
  if (
    tokens.length <= 3 &&
    !hasNumberToken &&
    tokens.some((t) => yesSet.has(t))
  ) {
    return { ...empty, kind: "confirm" };
  }

  // Pull numbers, fraction, unit; the rest is candidate item text.
  const { numbers, fraction, unit, remainder } = extractNumeric(joinNameUnits(tokens, index, lex), lex);

  // Is this a price UPDATE? (update cue phrase, or a price with a currency word)
  const normPad = padded(normalized);
  const hasUpdateCue = pack.updateKeywords.some((k) =>
    normPad.includes(padded(normalize(k, pack))),
  );
  const hasCurrency = remainder.some((t) => CURRENCY.has(t));
  const isUpdateShape = hasUpdateCue || (hasCurrency && numbers.length > 0);

  // Clean remainder into item text: drop stopwords, currency, and update-cue words.
  const updateCueTokens = cueTokens(pack.updateKeywords, pack, lex);
  const itemTokens = remainder.filter(
    (t) =>
      !STOPWORDS.has(t) && !CURRENCY.has(t) && !updateCueTokens.has(t),
  );
  const itemText = itemTokens.join(" ") || null;

  const match = itemText
    ? matchItem(itemText, index, threshold)
    : { candidates: [], best: null, multiple: false, certain: false };

  const baseUnit = (match.best ?? match.candidates[0])?.baseUnit;
  const quantity = combineQuantity(numbers, fraction);
  const quantityInBase =
    baseUnit != null ? toBaseQuantity(quantity, unit, baseUnit) : null;
  const confidence = match.candidates[0]?.confidence ?? 0;

  if (isUpdateShape) {
    const price = numbers.length ? roundRupees(numbers[numbers.length - 1]) : null;
    // Need a known item AND a price to actually act on an update; else unknown.
    const kind: ParseKind = match.best && price !== null ? "update" : "unknown";
    return {
      kind, raw, normalized, itemText,
      candidates: match.candidates, matched: match.best, multiple: match.multiple, certain: match.certain,
      quantity: null, unit, quantityInBase: null, price, confidence,
    };
  }

  // Lookup shape. No known item -> unknown (logged as missing upstream).
  const understood = match.best !== null || match.multiple;
  return {
    kind: understood ? "lookup" : "unknown",
    raw, normalized, itemText,
    candidates: match.candidates, matched: match.best, multiple: match.multiple, certain: match.certain,
    quantity, unit, quantityInBase, price: null, confidence,
  };
}
