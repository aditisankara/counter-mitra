import { responseFor, type ResponseLocale } from "../lang";

// How a spoken reply is put together from recorded pieces. Any price can be said,
// including one the owner changes later, because amounts are joined:
// "2" thousand + "4" hundred + "35 rupees".

const NONE: ResponseLocale = { phrases: {} as ResponseLocale["phrases"], ttsLocales: [] };
const UNITS = ["kg", "piece", "bunch", "dozen", "litre"];

// VERIFY: joining forms ("ನೂರ", "ಸಾವಿರದ") with a native Kannada speaker.
const ONES: Record<string, string[]> = {
  kn: ["", "ಒಂದು", "ಎರಡು", "ಮೂರು", "ನಾಲ್ಕು", "ಐದು", "ಆರು", "ಏಳು", "ಎಂಟು", "ಒಂಬತ್ತು"],
  hi: ["", "एक", "दो", "तीन", "चार", "पांच", "छह", "सात", "आठ", "नौ"],
  en: ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"],
};
const KN_HUNDREDS = ["", "ನೂರ", "ಇನ್ನೂರ", "ಮುನ್ನೂರ", "ನಾನೂರ", "ಐನೂರ", "ಆರುನೂರ", "ಏಳುನೂರ", "ಎಂಟುನೂರ", "ಒಂಬೈನೂರ"];
const hundreds = (l: string, n: number) => (l === "kn" ? KN_HUNDREDS[n] : `${ONES[l][n]} ${l === "hi" ? "सौ" : "hundred"}`);
const thousands = (l: string, n: number) => `${ONES[l][n]} ${{ kn: "ಸಾವಿರದ", hi: "हज़ार", en: "thousand" }[l]}`;

/** "{item}, {price} rupees per {unit}" -> the part around {price}, and around {unit}. */
function shape(lang: string): { money: string; per: string } {
  const p = responseFor(lang, NONE).phrases;
  return {
    money: p.price.replace("{item}, ", ""),
    per: p.perUnit.replace("{item}, ", "").replace(p.price.replace("{item}, ", ""), "").trim(),
  };
}

const money = (lang: string, n: number) => shape(lang).money.replace("{price}", String(n));

function amount(lang: string, n: number): string[] | null {
  if (!Number.isInteger(n) || n < 1 || n > 9999) return null;
  const out: string[] = [];
  let rest = n;
  if (rest > 1000 && rest % 1000) { out.push(thousands(lang, Math.floor(rest / 1000))); rest %= 1000; }
  if (rest > 100 && rest < 1000 && rest % 100) { out.push(hundreds(lang, Math.floor(rest / 100))); rest %= 100; }
  out.push(money(lang, rest)); // 1-99, or a round hundred or thousand
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The recordings that say `text`, in order. `null` marks an item with no recording. */
export function piecesFor(text: string, lang: string, has: (line: string) => boolean): (string | null)[] | null {
  if (has(text)) return [text];
  const name = (s: string) => (has(s) ? s : null);
  const p = responseFor(lang, NONE).phrases;
  if (!p.price) return null;
  for (const t of [p.perUnit, p.price]) {
    const order = [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    const m = new RegExp(`^${escape(t).replace("\\{item\\}", "(.+)").replace("\\{price\\}", "(\\d+)").replace("\\{unit\\}", "(\\w+)")}$`).exec(text);
    if (!m) continue;
    const said = amount(lang, Number(m[order.indexOf("price") + 1]));
    if (!said) return null;
    const unitAt = order.indexOf("unit");
    const per = unitAt < 0 ? [] : [shape(lang).per.replace("{unit}", m[unitAt + 1])];
    const tail = unitAt >= 0 && unitAt < order.indexOf("price") ? [...per, ...said] : [...said, ...per];
    return tail.every(has) ? [name(m[1]), ...tail] : null;
  }
  const asked = /^(.+)\?$/.exec(text);
  return asked && has(asked[1]) ? [asked[1]] : null;
}

/** Everything to record for one language. `items`: name as spoken, price and unit. */
export function linesToRecord(lang: string, items: { name: string; price: number; unit: string }[]): string[] {
  const p = responseFor(lang, NONE).phrases;
  const nine = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  return [...new Set([
    p.unknown, p.sayAgain, p.chooseVariant, p.unchecked,
    // The shop's list as it ships, each said in one go: the most natural.
    ...items.map((i) => p.perUnit.replace("{item}", i.name).replace("{price}", String(i.price)).replace("{unit}", i.unit)),
    ...items.map((i) => i.name),
    ...UNITS.map((u) => shape(lang).per.replace("{unit}", u)),
    ...Array.from({ length: 99 }, (_, i) => money(lang, i + 1)),
    ...nine.flatMap((n) => [money(lang, n * 100), money(lang, n * 1000), hundreds(lang, n), thousands(lang, n)]),
  ])];
}
