import type { BaseUnit } from "../db/types";
import type { CanonicalUnit } from "../lang/types";
import type { Lexicon } from "./lexicon";

const DIGIT_RE = /^\d+(?:\.\d+)?$/;

/** Is this token a number (digit or a known number word)? */
function numberValue(token: string, lex: Lexicon): number | null {
  if (DIGIT_RE.test(token)) return parseFloat(token);
  const w = lex.numberWords[token];
  return w === undefined ? null : w;
}

/**
 * Does the next number go on with this one ("two" "hundred" "fifty"), or start
 * another? "1 2 kg" is two numbers. Adding them up would quote the price of three.
 */
function goesOn(before: string, next: string, lex: Lexicon): boolean {
  const a = numberValue(before, lex)!, b = numberValue(next, lex)!;
  if (!DIGIT_RE.test(next) && (b === 100 || b === 1000)) return true;
  if (a >= 100 && a % 100 === 0) return b < 100;
  if (DIGIT_RE.test(before) || DIGIT_RE.test(next)) return false;
  return (a >= 20 && a < 100 && a % 10 === 0 && b < 10) || (a >= 1 && a <= 9 && b >= 10 && b < 100); // "forty eight", "two fifty"
}

/**
 * Compose a run of number tokens into one value.
 * "forty eight" -> 48, "two hundred fifty" -> 250, "48" -> 48, "2" "hundred" -> 200.
 */
export function composeNumber(tokens: string[], lex: Lexicon): number | null {
  let total = 0;
  let current = 0;
  let seen = false;
  for (const t of tokens) {
    const v = numberValue(t, lex);
    if (v === null) return seen ? total + current : null;
    seen = true;
    if (v === 100) current = (current || 1) * 100;
    else if (v === 1000) {
      total += (current || 1) * 1000;
      current = 0;
    } else if (current >= 1 && current <= 9 && v >= 10 && v < 100) current = current * 100 + v; // "two fifty"
    else current += v;
  }
  return seen ? total + current : null;
}

export interface NumericExtract {
  numbers: number[];
  fraction: number | null;
  unit: CanonicalUnit | null;
  remainder: string[];
}

/** Pull numbers, a fraction word, and a unit word out of a token list. */
export function extractNumeric(tokens: string[], lex: Lexicon): NumericExtract {
  const numbers: number[] = [];
  let fraction: number | null = null;
  let unit: CanonicalUnit | null = null;
  const remainder: string[] = [];
  let run: string[] = [];

  const flush = () => {
    if (run.length) {
      const v = composeNumber(run, lex);
      if (v !== null) numbers.push(v);
      run = [];
    }
  };

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (numberValue(t, lex) !== null) {
      if (run.length && !goesOn(run[run.length - 1], t, lex)) flush();
      run.push(t);
      continue;
    }
    // "two hundred and fifty"
    if (t === "and" && run.length && tokens[i + 1] && numberValue(tokens[i + 1], lex) !== null) continue;
    flush();
    // "dhai sau gram" is 250 grams, not 2.5.
    if (t in lex.fractionWords && tokens[i + 1] && numberValue(tokens[i + 1], lex) === 100) {
      numbers.push(lex.fractionWords[t] * 100);
      i++;
      continue;
    }
    if (fraction === null && t in lex.fractionWords) {
      fraction = lex.fractionWords[t];
    } else if (unit === null && t in lex.unitWords) {
      unit = lex.unitWords[t];
    } else {
      remainder.push(t);
    }
  }
  flush();
  return { numbers, fraction, unit, remainder };
}

/**
 * Combine a count and a fraction into one quantity.
 * "two" -> 2, "paav" -> 0.25, "one" + "half" -> 1.5, "sava" -> 1.25 (standalone).
 */
export function combineQuantity(
  numbers: number[],
  fraction: number | null,
): number | null {
  const count = numbers.length ? numbers[0] : null;
  if (fraction !== null && count !== null && fraction < 1) return count + fraction;
  if (fraction !== null) return fraction;
  return count;
}

const DIMENSION: Record<CanonicalUnit, "mass" | "volume" | "count"> = {
  kg: "mass", g: "mass", litre: "volume", ml: "volume", piece: "count", dozen: "count", bunch: "count",
};
const BASE_DIMENSION: Record<BaseUnit, "mass" | "volume" | "count"> = {
  kg: "mass", g: "mass", litre: "volume", piece: "count", bunch: "count",
};
const UNIT_IN_STANDARD: Record<CanonicalUnit, number> = {
  kg: 1, g: 0.001, litre: 1, ml: 0.001, piece: 1, dozen: 12, bunch: 1,
};
const BASE_IN_STANDARD: Record<BaseUnit, number> = {
  kg: 1, g: 0.001, litre: 1, piece: 1, bunch: 1,
};

/** Conversion factor from `unit` to `baseUnit`, or null if dimensions differ. */
export function unitFactor(unit: CanonicalUnit, baseUnit: BaseUnit): number | null {
  if (DIMENSION[unit] !== BASE_DIMENSION[baseUnit]) return null;
  return UNIT_IN_STANDARD[unit] / BASE_IN_STANDARD[baseUnit];
}

/**
 * Quantity expressed in the item's base unit.
 *  - no quantity -> null (means "per-unit price")
 *  - no unit word -> treat the number as a count of base units
 *  - unit that cannot apply to the item ("half kilo" of a per-piece lemon) -> null,
 *    so the caller states the per-unit price instead of multiplying nonsense
 */
export function toBaseQuantity(
  quantity: number | null,
  unit: CanonicalUnit | null,
  baseUnit: BaseUnit,
): number | null {
  if (quantity === null) return null;
  if (unit === null) return quantity;
  const f = unitFactor(unit, baseUnit);
  return f === null ? null : quantity * f;
}
