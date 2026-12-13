// "Sugar is now 48 rupees a kg, and I restocked 50 kg today" -> what to write down.
//
// No AI service: it runs on the phone, always gives the same result, and can never
// make up a number. Every number said is given a job (a price, stock, what it cost,
// "per 100 g", "2 days ago") by the words around it, and then an item.

import type { BaseUnit, Item } from "../../db/types";
import { universalPack } from "../../lang";
import type { CanonicalUnit } from "../../lang/types";
import { buildMatchIndex, matchItem, normalize, toBaseQuantity, tokenize } from "../../parser";
import { plainNumbers } from "../../parser/normalize";
import { foldSpelling } from "../../parser/fuzzy";
import { buildLexicon, type Lexicon } from "../../parser/lexicon";
import type { IndexedItem } from "../../parser/match";
import * as W from "./words";

export interface Note {
  item: Item;
  /** New price for one of the item's own unit. */
  price?: number;
  /** Stock that came in, in the item's own unit. */
  stock?: number;
  /** What the stock cost, for one of the item's own unit. */
  cost?: number;
  daysAgo: number;
  /** Set when a person should say yes first, and why. */
  check?: "far-from-old-price" | "item-guess" | "stock-or-not" | "two-prices";
}

/** Something is missing: what to ask, and what is known so far. */
export interface Missing {
  need: "item" | "which" | "price" | "stock" | "unit";
  /** For "which": the items it could be. For "price", "stock", "unit": the item. */
  items: Item[];
  price?: { value: number; per: number; unit: CanonicalUnit | null };
  stock?: { value: number; unit: CanonicalUnit | null };
  daysAgo: number;
  /** A name that is not on the list. */
  unknown?: string;
}

export type Understood = { notes: Note[]; missing: Missing | null };

export interface ShopWords { items: Item[]; index: IndexedItem[]; names: Map<string, Item[]>; lex: Lexicon; longest: number }

const pack = universalPack();
const lexicon = buildLexicon(pack);
const squash = (words: string[]) => words.filter((w) => !W.OF.has(w)).map(foldSpelling).join("");

export function shopWords(items: Item[]): ShopWords {
  const names = new Map<string, Item[]>();
  const index = buildMatchIndex(items, pack);
  let longest = 1;
  for (const entry of index) {
    const item = items.find((i) => i.id === entry.id)!;
    for (const term of entry.terms) {
      const words = term.split(" ");
      longest = Math.max(longest, words.length);
      const key = squash(words);
      const list = names.get(key) ?? [];
      if (!list.includes(item)) names.set(key, [...list, item]);
    }
  }
  return { items, index, names, lex: lexicon, longest };
}

// ── Words ───────────────────────────────────────────────────────────────────

interface Token { text: string; stop?: boolean }

/** Kannada and Hindi endings on an item name: "ಸಕ್ಕರೆಯ ಬೆಲೆ", "onions". */
const ENDINGS = ["ಯನ್ನು", "ನ್ನು", "ವನ್ನು", "ಯದು", "ಯ", "ಗೆ", "ದು", "ದ", "ನ", "ವು", "es", "s"].map((e) => normalize(e, pack));

function tokens(raw: string): Token[] {
  const text = plainNumbers(raw)
    .replace(/[​-‍]/g, "")
    .replace(/(\d),(?=\d{2,3}(\D|$))/g, "$1")
    .replace(/\b(note|write|jot|put|noted|wrote)\s+(it\s+|this\s+)?down\b/gi, "note ") // not "down" as in cheaper
    .replace(/₹/g, " rupees ").replace(/\/-/g, " rupees ").replace(/\brs\.?(?=\W|\d)/gi, " rupees ")
    .replace(/रु\.|रू\.|ರೂ\./g, " rupees ")
    .replace(/(?<!\d)1\s?-?\s?ಕ್ಕೆ/g, " ಒಂದಕ್ಕೆ ")
    .replace(/\/\s*(?=\p{L})/gu, " per ")
    .replace(/\bk\.?\s?g\.?(?=\W|$)/gi, "kg ").replace(/ಕೆ\.?\s?ಜಿ\.?/g, "ಕೆಜಿ").replace(/के\.?\s?जी\.?/g, "केजी")
    .replace(/(\d)(?=[^\d.,\s])/g, "$1 ").replace(/([^\d.,\s])(?=\d)/g, "$1 ");
  const out: Token[] = [];
  for (const part of text.split(/(?<!\d)[.]|[.](?!\d)|[,;:!?।|\n]+|\s[-–—]\s/)) {
    const words = tokenize(normalize(part, pack));
    const kept = words.filter((w, i) => !(i > 0 && W.sound(w) === "do" && W.POLITE_DO.has(words[i - 1])));
    if (!kept.length) continue;
    if (out.length) out.push({ text: "", stop: true });
    out.push(...kept.map((w) => ({ text: w })));
  }
  return out;
}

/** Relative price arithmetic is a protected local rule, never delegated to an LLM. */
export function isRelativePriceRequest(raw: string): boolean {
  const said = tokens(raw).filter((token) => !token.stop).map((token) => token.text);
  return said.some((word) => W.UP.has(word) || W.DOWN.has(word));
}

/** Unit word -> unit, and whether its ending means "for one" (ಕೆಜಿಗೆ). */
function unitOf(word: string): { unit: CanonicalUnit; per: boolean } | null {
  const per = /(ಗೆ|ಕ್ಕೆ)$/.test(word);
  const direct = lexicon.unitWords[word];
  if (direct) return { unit: direct, per };
  const stem = word.replace(/(ಿಗೆ|ಗೆ|ಕ್ಕೆ)$/, "");
  const unit = lexicon.unitWords[stem] ?? lexicon.unitWords[`${stem}ು`];
  return per && unit ? { unit, per } : null;
}

const digits = (w: string) => /^\d+(\.\d+)?$/.test(w);
const ONE_FOR = new Set(["ಒಂದಕ್ಕೆ", "ಒಂದಕ್ಕ"].map((w) => normalize(w, pack)));
const foldedNumbers = new Map(Object.entries(lexicon.numberWords).map(([w, n]) => [foldSpelling(w), n]));
function numberOf(word: string): number | null {
  if (digits(word)) return Number(word);
  return lexicon.numberWords[word] ?? foldedNumbers.get(foldSpelling(word)) ?? null;
}

interface Figure { value: number; from: number; to: number }

/** Read one number starting at `i`: "48", "forty eight", "one sixty", "ढाई सौ", "half". */
function readFigure(t: Token[], i: number): Figure | null {
  const at = (k: number) => (t[k] && !t[k].stop ? t[k].text : "");
  const frac = lexicon.fractionWords[at(i)];
  if (frac !== undefined) {
    const next = numberOf(at(i + 1));
    if (next === 100 || next === 1000) return { value: frac * next, from: i, to: i + 2 };
    return { value: frac, from: i, to: i + 1 + (at(i + 1) === "a" ? 1 : 0) };
  }
  if (digits(at(i))) {
    const next = digits(at(i + 1)) ? null : numberOf(at(i + 1));
    if (next === 100 || next === 1000) return { value: Number(at(i)) * next, from: i, to: i + 2 };
    return { value: Number(at(i)), from: i, to: i + 1 };
  }
  if (numberOf(at(i)) === 1 && digits(at(i + 1))) return readFigure(t, i + 1); // "ಒಂದು 100 ಗ್ರಾಂ"
  let total = 0, current = 0, k = i, last = Infinity;
  for (; ; k++) {
    if (at(k) === "and" && k > i && numberOf(at(k + 1)) !== null && !digits(at(k + 1)) && last >= 100) continue;
    const v = digits(at(k)) ? null : numberOf(at(k));
    if (v === null) break;
    if (v === 100) current = (current || 1) * 100;
    else if (v === 1000) { total += (current || 1) * 1000; current = 0; }
    else if (current >= 1 && current <= 9 && last < 10 && v >= 10 && v < 100) current = current * 100 + v; // "one sixty"
    else if (last >= 100 || (last >= 20 && last % 10 === 0 && v < 10) || last === Infinity) current += v;
    else break; // a new number begins
    last = v;
  }
  if (k === i) return null;
  let value = total + current;
  if (at(k) === "and" && (at(k + 1) === "half" || (at(k + 1) === "a" && at(k + 2) === "half"))) { value += 0.5; k += at(k + 1) === "a" ? 3 : 2; }
  return { value, from: i, to: k };
}

// ── Items ───────────────────────────────────────────────────────────────────

interface Mention { items: Item[]; from: number; to: number; text: string }

function nameAt(shop: ShopWords, words: string[]): Item[] | null {
  const direct = shop.names.get(squash(words));
  if (direct) return direct;
  const last = words[words.length - 1];
  for (const e of ENDINGS) {
    if (last.length <= e.length + 2 || !last.endsWith(e)) continue;
    const found = shop.names.get(squash([...words.slice(0, -1), last.slice(0, -e.length)]));
    if (found) return found;
  }
  return null;
}

/** A word that has its own job here is not an item by itself. */
const isJobWord = (w: string) => W.PRICE.has(w) || W.NOW.has(w) || W.CURRENCY.has(w) || W.NOTE.has(w) || unitOf(w) !== null || lexicon.fractionWords[w] !== undefined;

function mentions(t: Token[], shop: ShopWords): Mention[] {
  const out: Mention[] = [];
  for (let i = 0; i < t.length; i++) {
    for (let n = Math.min(shop.longest + 1, t.length - i); n >= 1; n--) {
      const slice = t.slice(i, i + n);
      if (slice.some((x) => x.stop)) continue;
      const words = slice.map((x) => x.text);
      if (W.OF.has(words[0]) || W.OF.has(words[n - 1])) continue;
      if (n === 1 && isJobWord(words[0])) continue;
      const items = nameAt(shop, words);
      if (!items) continue;
      out.push({ items, from: i, to: i + n, text: words.join(" ") });
      i += n - 1;
      break;
    }
  }
  return out;
}

// ── Sentences ───────────────────────────────────────────────────────────────

interface Amount {
  value: number;
  unit: CanonicalUnit | null;
  /** "per 100 g", "ಕೆಜಿಗೆ": what a price is for, not stock. */
  per: boolean;
  money: boolean;
  /** Which comma- or and-separated piece it is in. */
  piece: number;
  from: number;
  to: number;
}

interface Piece { from: number; to: number; mention: Mention | null }

const any = (t: Token[], from: number, to: number, list: W.Words) => {
  for (let i = from; i < to; i++) if (!t[i].stop && list.has(t[i].text)) return true;
  return false;
};

/** Take out "yesterday", "2 days ago". Returns the days, and the rest of the words. */
function takeDay(t: Token[], isItem: boolean[]): { daysAgo: number; rest: Token[] } {
  for (let i = 0; i < t.length; i++) {
    const f = t[i].stop ? null : readFigure(t, i);
    if (f && t[f.to] && W.DAY.has(t[f.to].text) && t[f.to + 1] && W.AGO.has(t[f.to + 1].text) && f.value <= 60) {
      return { daysAgo: Math.round(f.value), rest: [...t.slice(0, i), ...t.slice(f.to + 2)] };
    }
  }
  let daysAgo = 0;
  const rest: Token[] = [];
  outer: for (let i = 0; i < t.length; i++) {
    if (!isItem[i]) for (const [words, n] of W.DAYS) {
      if (words.every((w, k) => t[i + k] && !t[i + k].stop && t[i + k].text === w)) {
        daysAgo = Math.max(daysAgo, n);
        i += words.length - 1;
        continue outer;
      }
    }
    rest.push(t[i]);
  }
  return { daysAgo, rest };
}

function amounts(t: Token[], taken: boolean[], piece: number[]): Amount[] {
  const out: Amount[] = [];
  const word = (i: number) => (t[i] && !t[i].stop && !taken[i] ? t[i].text : "");
  const usedCurrency = new Set<number>();
  for (let i = 0; i < t.length; i++) {
    if (t[i].stop || taken[i]) continue;
    if (ONE_FOR.has(t[i].text)) { out.push({ value: 1, unit: null, per: true, money: false, piece: piece[i], from: i, to: i + 1 }); continue; }
    const f = readFigure(t, i);
    if (!f || taken.slice(f.from, f.to).some(Boolean)) {
      // A unit with no number: "48 rupees a kg", "ಕೆಜಿಗೆ 48".
      const u = unitOf(t[i].text);
      if (u) out.push({ value: 1, unit: u.unit, per: true, money: false, piece: piece[i], from: i, to: i + 1 });
      else if (W.PER.has(t[i].text) && t[i].text !== "a" && t[i].text !== "an" && !unitOf(word(i + 1)) && !readFigure(t, i + 1)) {
        out.push({ value: 1, unit: null, per: true, money: false, piece: piece[i], from: i, to: i + 1 }); // "8 rupees each"
      }
      continue;
    }
    // "8 रुपये का एक": eight rupees for one.
    if (f.value === 1 && W.OF.has(word(f.from - 1)) && out[out.length - 1]?.money && !unitOf(word(f.to))) {
      out.push({ value: 1, unit: null, per: true, money: false, piece: piece[i], from: f.from, to: f.to });
      i = f.to - 1;
      continue;
    }
    let to = f.to;
    if (word(to) === "a" && unitOf(word(to + 1))) to++; // "half a kilo"
    const u = unitOf(word(to));
    const before = word(f.from - 1), after = word(to);
    if (u && !(W.CURRENCY.has(before) && !usedCurrency.has(f.from - 1))) {
      out.push({ value: f.value, unit: u.unit, per: u.per || (W.PER.has(before) && before !== "a"), money: false, piece: piece[i], from: f.from, to: to + 1 });
      i = to;
      continue;
    }
    let money = false;
    if (W.CURRENCY.has(after)) { money = true; usedCurrency.add(to); to++; }
    else if (W.CURRENCY.has(before) && !usedCurrency.has(f.from - 1)) { money = true; usedCurrency.add(f.from - 1); }
    out.push({ value: f.value, unit: null, per: false, money, piece: piece[i], from: f.from, to });
    i = to - 1;
  }
  return out;
}

/** Give each item the words that go with it. */
function pieces(t: Token[], found: Mention[], isNumber: boolean[]): Piece[] {
  if (found.length <= 1) return [{ from: 0, to: t.length, mention: found[0] ?? null }];
  const breaks = (a: number, b: number) => { // last comma or "and" between two places
    for (let i = b - 1; i >= a; i--) if (t[i].stop || W.JOIN.has(t[i].text)) return i;
    return -1;
  };
  const numbersFirst = isNumber.slice(0, found[0].from).some(Boolean);
  const cuts = [0];
  for (let m = 1; m < found.length; m++) {
    const a = found[m - 1].to, b = found[m].from;
    const cut = breaks(a, b);
    cuts.push(cut >= 0 ? cut : numbersFirst ? a : b);
  }
  return found.map((mention, m) => ({ from: cuts[m], to: cuts[m + 1] ?? t.length, mention }));
}

const close = (a: number, b: number) => Math.abs(Math.log(a / b));

/** Which of several same-named items is meant, from the other words said ("premium"). */
function narrow(items: Item[], words: string[], shop: ShopWords): Item[] {
  const entries = shop.index.filter((e) => items.some((i) => i.id === e.id));
  const scored = entries.map((e) => ({
    id: e.id,
    hits: words.filter((w) => w.length > 2 && e.terms.some((term) => term.split(" ").some((x) => foldSpelling(x) === foldSpelling(w)))).length,
  }));
  const most = Math.max(...scored.map((s) => s.hits));
  const best = scored.filter((s) => s.hits === most);
  return most > 0 && best.length < items.length ? items.filter((i) => best.some((b) => b.id === i.id)) : items;
}

/** The items named in a question. Other words do not matter here: nothing is written. */
export function itemsIn(raw: string, shop: ShopWords): Item[] {
  const t = tokens(raw), said = t.filter((x) => !x.stop).map((x) => x.text);
  const found = mentions(t, shop);
  if (found.length) return [...new Set(found.flatMap((m) => (m.items.length > 1 ? narrow(m.items, said, shop) : m.items)))];
  const rest = said.filter((w) => !isPlain(w) && !W.ASKS.has(w) && !W.OTHER_JOBS.has(w) && !W.NOT_WORDS.has(w));
  if (!rest.length) return [];
  const m = matchItem(rest.join(" "), shop.index, 0.62);
  return m.certain ? m.candidates.map((c) => shop.items.find((i) => i.id === c.id)!) : [];
}

/** `waiting`: what the assistant asked for last, if anything. */
export function understand(raw: string, shop: ShopWords, waiting: Missing | null = null): Understood | null {
  const all = tokens(raw);
  if (!all.length) return null;
  // "Kala chana" is an item, not "kal" (yesterday).
  const names = mentions(all, shop);
  const { daysAgo, rest: t } = takeDay(all, all.map((_, i) => names.some((m) => i >= m.from && i < m.to)));
  const said = t.filter((x) => !x.stop).map((x) => x.text);
  const question = (said.some((w) => W.ASKS.has(w)) || /\b(do|does|did)\s+(i|we|you)\b/i.test(raw)) && !(said.some((w) => W.NOTE.has(w)) && /\d/.test(raw));
  if (question || said.some((w) => W.OTHER_JOBS.has(w)) || said.some((w) => W.NOT_WORDS.has(w))) return null;

  const found = mentions(t, shop);
  const taken = t.map((_, i) => found.some((m) => i >= m.from && i < m.to));
  // Commas and "and" separate thoughts.
  let p = 0;
  const pieceOf = t.map((x, i) => { if (x.stop || (W.JOIN.has(x.text) && !readFigure(t, i))) p++; return p; });
  const figures = amounts(t, taken, pieceOf);

  const answer = waiting && fillIn(waiting, t, found, figures, shop, daysAgo);
  if (answer) return answer;

  const noteWord = said.some((w) => W.NOTE.has(w)), setWord = said.some((w) => W.SET.has(w));
  const priceWord = said.some((w) => W.PRICE.has(w) || W.UP.has(w) || W.DOWN.has(w));
  const addStock = said.some((w) => W.ADD.has(w)) && found.length > 0 && !figures.some((f) => f.money);
  const stockWord = said.some((w) => W.STOCK.has(w)) || addStock;

  // The same item named twice is one item.
  const merged: Mention[] = [];
  for (const m of found) {
    const prev = merged[merged.length - 1];
    if (prev && prev.items.some((i) => m.items.includes(i))) {
      const both = prev.items.filter((i) => m.items.includes(i));
      merged[merged.length - 1] = { ...prev, items: both };
    } else merged.push(m);
  }
  const isNumber = t.map((_, i) => figures.some((f) => i >= f.from && i < f.to));
  const notes: Note[] = [];
  let missing: Missing | null = null;

  for (const part of pieces(t, merged, isNumber)) {
    const here = figures.filter((f) => f.from >= part.from && f.from < part.to);
    const words = t.slice(part.from, part.to).filter((x, k) => !x.stop && !isNumber[part.from + k]).map((x) => x.text);
    let items = part.mention?.items ?? [];
    let check: Note["check"];
    let unknown: string | undefined;
    const left = words.filter((w) => !isPlain(w));
    if (items.length > 1) items = narrow(items, left, shop);
    if (!items.length && left.length) {
      const m = matchItem(left.join(" "), shop.index, 0.62);
      if (m.candidates.length) {
        items = m.candidates.map((c) => shop.items.find((i) => i.id === c.id)!).filter(Boolean);
        if (!m.certain) check = "item-guess";
      } else unknown = left.join(" ");
    }
    // "Kasuri methi" is not "methi": a word we do not know beside the name means it may
    // be something else. Asked to add it, it is a new item; otherwise check first.
    const m = part.mention;
    if (m && items.length) {
      const extra = (i: number) => i >= part.from && i < part.to && !t[i].stop && !isNumber[i] && !isPlain(t[i].text) && !belongs(t[i].text, items, shop);
      if (extra(m.from - 1) || extra(m.to)) {
        if (said.some((w) => W.ADD.has(w) || W.NEW_ITEM.has(w))) {
          let a = m.from, b = m.to;
          while (extra(a - 1)) a--;
          while (extra(b)) b++;
          unknown = t.slice(a, b).map((x) => x.text).join(" ");
          items = [];
        } else check ??= "item-guess";
      }
    }
    const read = readPart(t, part, here, pieceOf, { stockWord, addStock, priceWord, setWord, noteWord, hasItem: items.length > 0 });
    if (!read) {
      // Asked to note or change something, but no number was said.
      const open = items.length > 0 && (noteWord || (setWord && priceWord) || stockWord);
      if ((open || (noteWord && !items.length && !unknown)) && !here.length) {
        missing ??= items.length === 1 ? { need: stockWord ? "stock" : "price", items, daysAgo } : { need: items.length ? "which" : "item", items, daysAgo };
      }
      continue;
    }
    const base = { daysAgo, price: read.price, stock: read.stock };
    if (!items.length) { missing ??= { need: "item", items: [], unknown, ...base }; continue; }
    if (items.length > 1) { missing ??= { need: "which", items: items.slice(0, 8), ...base }; continue; }
    const done = finish(items[0], read, daysAgo, check);
    if ("need" in done) missing ??= done; else notes.push(done);
  }
  return notes.length || missing ? { notes, missing } : null;
}

/** Does this word belong to the name of one of these items? */
const belongs = (w: string, items: Item[], shop: ShopWords) => shop.index.some((e) => items.some((i) => i.id === e.id)
  && e.terms.some((term) => term.split(" ").some((x) => foldSpelling(x) === foldSpelling(w))));

const isPlain = (w: string) => [W.CURRENCY, W.PER, W.JOIN, W.OF, W.PRICE, W.NOW, W.STOCK, W.ADD, W.AT, W.NOTE, W.SET, W.UP, W.DOWN, W.TO, W.BY, W.FROM, W.FILLER].some((l) => l.has(w))
  || unitOf(w) !== null || numberOf(w) !== null;

interface Read {
  price?: { value: number; per: number; unit: CanonicalUnit | null };
  /** "by 2 rupees": +2 or -2, unless the number is near the price itself. */
  change?: number;
  mustBe?: "by" | "to";
  stock?: { value: number; unit: CanonicalUnit | null };
  cost?: { value: number; perUnit: boolean };
  check?: Note["check"];
}

interface Hints { stockWord: boolean; addStock: boolean; priceWord: boolean; setWord: boolean; noteWord: boolean; hasItem: boolean }

/** Give every number in this part a job. */
function readPart(t: Token[], part: Piece, here: Amount[], pieceOf: number[], hints: Hints): Read | null {
  if (!here.some((f) => !f.per)) return null;
  const pieceHas = (n: number, list: W.Words) => t.some((x, i) => !x.stop && pieceOf[i] === n && i >= part.from && i < part.to && list.has(x.text));
  const stockIn = (n: number) => pieceHas(n, W.STOCK) || (hints.addStock && pieceHas(n, W.ADD));
  const out: Read = {};

  const money = here.filter((f) => f.money);
  const sized = here.filter((f) => f.unit && !f.money && !f.per);
  const bare = here.filter((f) => !f.unit && !f.money && !f.per);
  const per = here.filter((f) => f.per);

  // Stock: an amount near a word like "restocked", or with no price beside it.
  const hasPrice = (n: number) => money.some((m) => m.piece === n) || bare.some((b) => b.piece === n);
  let stock = hints.stockWord ? sized.find((f) => stockIn(f.piece)) ?? sized.find((f) => !hasPrice(f.piece)) : undefined;
  if (!stock && hints.stockWord) {
    // "I restocked 200 eggs": no unit said. Not the number after a price word.
    const b = bare.find((f) => stockIn(f.piece) && !nearPrice(t, f)) ?? (money.length ? undefined : bare.length > 1 ? bare.find((f) => !nearPrice(t, f)) : undefined);
    if (b && !money.includes(b)) stock = b;
  }
  // "अब 48 किलो", with "rupees" lost on the way: a price, since stock words are missing.
  const lostRupees = !hints.stockWord && sized.length === 1 && !money.length && !bare.length && sized[0].value > 0
    && (hints.priceWord || any(t, part.from, part.to, W.NOW));
  if (lostRupees) return { price: { value: sized[0].value, per: 1, unit: sized[0].unit } };
  if (!stock && !hints.stockWord && sized.length && !money.length && !bare.length) {
    stock = sized[0]; // "Sugar 50 kg": probably stock, so ask
    out.check = "stock-or-not";
  }
  if (stock) out.stock = { value: stock.value, unit: stock.unit };

  // Money: the selling price, unless it is what the stock cost.
  let prices = [...money, ...bare.filter((b) => b !== stock)].sort((a, b) => a.from - b.from);
  if (stock) {
    const cost = prices.find((m) => m.piece === stock!.piece && !pieceHas(m.piece, W.PRICE) && !pieceHas(m.piece, W.NOW)
      && (pieceHas(m.piece, W.BOUGHT) || W.AT.has(t[m.from - 1]?.text ?? "") || W.AT.has(t[m.to]?.text ?? "") || W.CURRENCY_FOR.has(t[m.to - 1]?.text ?? "")));
    if (cost) {
      out.cost = { value: cost.value, perUnit: per.some((f) => f.piece === cost.piece) };
      prices = prices.filter((m) => m !== cost);
    }
  }
  // Without "rupees", a lone number needs an item or a word that makes it a price.
  if (prices.length && !money.length && !hints.hasItem && !hints.priceWord && !hints.setWord && !hints.noteWord) prices = [];
  if (prices.length) {
    // "from 45 to 48": the last one. Otherwise two prices need a question.
    // "2 रुपये से बढ़ाओ" has one number: up by two, not up from two.
    const from = prices.length > 1 && prices.some((m) => W.FROM.has(t[m.from - 1]?.text ?? "") || W.FROM.has(t[m.to]?.text ?? ""));
    const m = prices[prices.length - 1];
    if (prices.length > 1 && !from) out.check = "two-prices";
    const size = per.find((f) => f.piece === m.piece) ?? sized.find((f) => f !== stock && f.piece === m.piece) ?? per[0] ?? sized.find((f) => f !== stock);
    out.price = { value: m.value, per: size?.value ?? 1, unit: size?.unit ?? null };
    const up = any(t, part.from, part.to, W.UP), down = any(t, part.from, part.to, W.DOWN);
    if ((up || down) && !from) {
      out.change = (down && !up ? -1 : 1) * m.value;
      const before = t[m.from - 1]?.text ?? "", after = t[m.to]?.text ?? "";
      out.mustBe = W.sound(before) === "by" || W.BY.has(after) ? "by" : W.TO.has(before) || W.TO.has(after) ? "to" : undefined;
    }
  }
  return out.price || out.stock ? out : null;
}

/** Is the nearest word before this number one about price? */
function nearPrice(t: Token[], f: Amount): boolean {
  for (let i = f.from - 1; i >= Math.max(0, f.from - 4) && !t[i].stop; i--) if (W.PRICE.has(t[i].text)) return true;
  return W.PRICE.has(t[f.to]?.text ?? "");
}

const tidy = (n: number) => Math.round(n * 100) / 100;

const inBase = (value: number, unit: CanonicalUnit | null, base: BaseUnit) => toBaseQuantity(value, unit, base);

function finish(item: Item, read: Read, daysAgo: number, check?: Note["check"]): Note | Missing {
  const note: Note = { item, daysAgo, check: check ?? read.check };
  const wrongUnit: Missing = { need: "unit", items: [item], daysAgo };
  if (read.stock) {
    const stock = inBase(read.stock.value, read.stock.unit, item.baseUnit);
    if (stock === null || !(stock > 0)) return wrongUnit;
    note.stock = tidy(stock);
  }
  if (read.cost && note.stock) {
    const old = item.pricePerUnit || read.cost.value;
    const each = read.cost.value / note.stock;
    note.cost = tidy(read.cost.perUnit || close(read.cost.value, old) <= close(each, old) ? read.cost.value : each);
  }
  if (read.price) {
    const size = inBase(read.price.per, read.price.unit, item.baseUnit);
    if (size === null || !(size > 0)) return wrongUnit;
    let price = read.price.value / size;
    const old = item.pricePerUnit;
    if (read.change !== undefined && old > 0) {
      // "Raise it from 43" (today's price): to what?
      if (read.mustBe === "by" && close(price, old) < 0.02) return { need: "price", items: [item], daysAgo };
      // "increase by 2" or "increase to 48"? When not said, the one that makes sense.
      const by = read.mustBe === "by" || (read.mustBe !== "to" && (price < old * 0.5 || (read.change < 0 && price > old && price < old * 1.01)));
      if (by) price = old + read.change / size;
    }
    if (!(price > 0)) return { need: "price", items: [item], daysAgo };
    note.price = tidy(price);
    if (old > 0 && (note.price > old * 2 || note.price < old / 2)) note.check ??= "far-from-old-price";
  }
  return note;
}

/** The assistant asked "which one?" or "what price?" and this may be the answer. */
function fillIn(w: Missing, t: Token[], found: Mention[], figures: Amount[], shop: ShopWords, daysAgo: number): Understood | null {
  const days = daysAgo || w.daysAgo;
  const numbers = figures.filter((f) => !f.per);
  const read = (): Read => ({ price: w.price, stock: w.stock });
  const done = (r: Note | Missing): Understood => ("need" in r ? { notes: [], missing: r } : { notes: [r], missing: null });
  if (w.need === "which" && !numbers.length) {
    const words = t.filter((x) => !x.stop).map((x) => x.text);
    const named = found.flatMap((m) => m.items).filter((i) => w.items.includes(i));
    const items = named.length === 1 ? named : narrow(w.items, words.filter((x) => !W.FILLER.has(x)), shop);
    if (items.length !== 1) return null;
    return w.price || w.stock ? done(finish(items[0], read(), days)) : { notes: [], missing: { need: "price", items, daysAgo: days } };
  }
  if (w.need === "item" && (w.price || w.stock) && !numbers.length && found.length === 1) {
    const { items } = found[0];
    return items.length === 1 ? done(finish(items[0], read(), days)) : { notes: [], missing: { ...w, need: "which", items, daysAgo: days } };
  }
  if ((w.need === "price" || w.need === "stock" || w.need === "unit") && !found.length && numbers.length === 1) {
    const [n] = numbers;
    const size = figures.find((f) => f.per);
    if (w.need === "stock" && !n.money) return done(finish(w.items[0], { stock: { value: n.value, unit: n.unit } }, days));
    if (w.need !== "stock" && !n.unit) return done(finish(w.items[0], { price: { value: n.value, per: size?.value ?? 1, unit: size?.unit ?? null } }, days));
  }
  return null;
}
