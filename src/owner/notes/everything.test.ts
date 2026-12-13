// Every item, under every name, with many prices and amounts, in all three languages.
import { describe, expect, it } from "vitest";
import { localizedName } from "../../counter/resolve";
import { SEED_ITEMS } from "../../db/seed";
import type { Item } from "../../db/types";
import { HINDI_NUMBERS, KANNADA_NUMBERS } from "../../lang/numberWords";
import { shopWords, understand } from "./understand";

const items: Item[] = SEED_ITEMS.map((s, i) => ({ ...s, id: i + 1, createdAt: 0, updatedAt: 0 }));
const shop = shopWords(items);
const UNIT: Record<string, Record<string, string>> = {
  en: { kg: "a kg", litre: "a litre", piece: "each", bunch: "a bunch" }, hi: { kg: "किलो", litre: "लीटर", piece: "पीस", bunch: "गड्डी" }, kn: { kg: "ಕೆಜಿಗೆ", litre: "ಲೀಟರಿಗೆ", piece: "ಪೀಸಿಗೆ", bunch: "ಕಟ್ಟಿಗೆ" },
};
const AMOUNT: Record<string, Record<string, string>> = {
  en: { kg: "kg", litre: "litres", piece: "pieces", bunch: "bunches" }, hi: { kg: "किलो", litre: "लीटर", piece: "पीस", bunch: "गड्डी" }, kn: { kg: "ಕೆಜಿ", litre: "ಲೀಟರ್", piece: "ಪೀಸ್", bunch: "ಕಟ್ಟು" },
};
type Say = (n: string, p: number, q: number, u: string, a: string) => string;
const PRICE: Record<string, Say[]> = {
  en: [(n, p, _q, u) => `Note down ${n} ${p} rupees ${u}`, (n, p, _q, u) => `${n} is now ₹${p} ${u}.`, (n, p) => `Set ${n} price to ${p}`],
  hi: [(n, p, _q, u) => `${n} ${p} रुपये ${u} नोट कर लो`, (n, p) => `${n} का दाम ${p} रुपये कर दो`, (n, p, _q, u) => `${n} अब ₹${p} ${u} है।`],
  kn: [(n, p) => `${n} ಬೆಲೆ ${p} ರೂಪಾಯಿ ನೋಟ್ ಮಾಡಿ`, (n, p, _q, u) => `${n} ಈಗ ${u} ${p} ರೂಪಾಯಿ.`, (n, p) => `${n} ${p} ರೂಪಾಯಿ ಮಾಡಿ`],
};
const STOCK: Record<string, Say[]> = {
  en: [(n, _p, q, _u, a) => `I restocked ${q} ${a} of ${n} today`, (n, _p, q, _u, a) => `${n} stock came, ${q} ${a}`],
  hi: [(n, _p, q, _u, a) => `आज ${q} ${a} ${n} आया`, (n, _p, q, _u, a) => `${n} ${q} ${a} मंगाया`],
  kn: [(n, _p, q, _u, a) => `ಇವತ್ತು ${q} ${a} ${n} ಬಂತು`, (n, _p, q, _u, a) => `${n} ${q} ${a} ಸ್ಟಾಕ್ ಬಂದಿದೆ`],
};
const BOTH: Record<string, Say[]> = {
  en: [(n, p, q, u, a) => `${n} is now ${p} rupees ${u}, and I restocked ${q} ${a} today`, (n, p, q, _u, a) => `Restocked ${q} ${a} ${n}, new price ${p}`],
  hi: [(n, p, q, u, a) => `${n} अब ${p} रुपये ${u} है और आज ${q} ${a} स्टॉक आया`, (n, p, q, _u, a) => `${q} ${a} ${n} आया, अब दाम ${p} रुपये`],
  kn: [(n, p, q, u, a) => `${n} ಈಗ ${u} ${p} ರೂಪಾಯಿ, ಇವತ್ತು ${q} ${a} ಸ್ಟಾಕ್ ಬಂತು`, (n, p, q, _u, a) => `${q} ${a} ${n} ಬಂತು, ಈಗ ಬೆಲೆ ${p} ರೂಪಾಯಿ`],
};

/** Said, and who it can be: a name shared by several items must be asked about. */
function check(said: string, owners: Item[], want: { price?: number; stock?: number }): string | null {
  const u = understand(said, shop);
  if (owners.length > 1) return u?.missing?.need === "which" && !u.notes.length && owners.every((o) => u.missing!.items.includes(o)) ? null : `${said} => ${show(u)}`;
  const n = u?.notes;
  return n?.length === 1 && !u!.missing && n[0].item === owners[0] && n[0].price === want.price && n[0].stock === want.stock ? null : `${said} => ${show(u)}`;
}
const show = (u: ReturnType<typeof understand>) => (u ? [...u.notes.map((n) => `${n.item.name} price ${n.price} stock ${n.stock}`), u.missing ? `asks ${u.missing.need} ${u.missing.items.map((i) => i.name)} ${u.missing.unknown ?? ""}` : ""].join("; ") : "nothing");

/** Who answers to this name. */
const byName = (name: string) => items.filter((i) => [i.name, ...i.aliases].some((a) => a.toLowerCase() === name.toLowerCase()));
const near = (i: Item, k: number) => Math.max(1, Math.round(i.pricePerUnit * (0.8 + (k % 5) * 0.1)));
const script = { en: /^[\x20-\x7e]+$/, hi: /[ऀ-ॿ]/, kn: /[ಀ-೿]/ };

describe.each(["en", "hi", "kn"] as const)("%s", (lang) => {
  const groups: [string, Say[], boolean, boolean][] = [["prices", PRICE[lang], true, false], ["stock", STOCK[lang], false, true], ["price and stock together", BOTH[lang], true, true]];
  it.each(groups)("%s for every item", (_what, says, p, s) => {
    const wrong = items.flatMap((item, k) => {
      const name = localizedName(item, lang), price = near(item, k), stock = [5, 10, 25, 50, 100][k % 5];
      return says.map((say) => check(say(name, price, stock, UNIT[lang][item.baseUnit], AMOUNT[lang][item.baseUnit]), byName(name), { price: p ? price : undefined, stock: s ? stock : undefined }));
    }).filter(Boolean);
    expect(wrong).toEqual([]);
  });

  it("every other name of every item", () => {
    const owners = new Map<string, Item[]>();
    for (const i of items) for (const a of i.aliases) owners.set(a, [...(owners.get(a) ?? []), i]);
    const wrong = [...owners]
      // In Latin letters "bele" is Kannada for price, while "tel" sounds like
      // the reserved English command word "tell". Both remain counter aliases.
      .filter(([a]) => script[lang].test(a) && a !== "bele" && !/\btel\b/i.test(a))
      .map(([a, who], k) => {
      const price = near(who[0], k);
      return check(PRICE[lang][k % 3](a, price, 0, UNIT[lang][who[0].baseUnit], ""), who, { price });
    }).filter(Boolean);
    expect(wrong).toEqual([]);
  });

  it("every price from 1 to 250", () => {
    const sugar = items.find((i) => i.name === "Sugar")!, name = localizedName(sugar, lang);
    const wrong = Array.from({ length: 250 }, (_, k) => k + 1).flatMap((n) => PRICE[lang].map((say) => check(say(name, n, 0, UNIT[lang].kg, ""), [sugar], { price: n }))).filter(Boolean);
    expect(wrong).toEqual([]);
  });
});

describe("numbers said as words", () => {
  const sugar = items.find((i) => i.name === "Sugar")!;
  it("Hindi, 1 to 99 and over a hundred", () => {
    expect(new Set(Object.values(HINDI_NUMBERS)).size).toBe(99);
    const wrong = Object.entries(HINDI_NUMBERS).flatMap(([w, n]) => [
      check(`चीनी ${w} रुपये किलो`, [sugar], { price: n }),
      check(`चीनी एक सौ ${w} रुपये किलो`, [sugar], { price: 100 + n }),
      check(`आज ${w} किलो चीनी आई`, [sugar], { stock: n }),
    ]).filter(Boolean);
    expect(wrong).toEqual([]);
  });
  it("Kannada, 20 to 99 and over a hundred", () => {
    expect(new Set(Object.values(KANNADA_NUMBERS)).size).toBe(80);
    const wrong = Object.entries(KANNADA_NUMBERS).flatMap(([w, n]) => [
      check(`ಸಕ್ಕರೆ ${w} ರೂಪಾಯಿ`, [sugar], { price: n }),
      check(`ಸಕ್ಕರೆ ನೂರ ${w} ರೂಪಾಯಿ ಮಾಡಿ`, [sugar], { price: 100 + n }),
      check(`ಇವತ್ತು ${w} ಕೆಜಿ ಸಕ್ಕರೆ ಬಂತು`, [sugar], { stock: n }),
    ]).filter(Boolean);
    expect(wrong).toEqual([]);
  });
  it("English, 1 to 199", () => {
    const ones = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
    const tens = "x x twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
    const word = (n: number): string => (n < 20 ? ones[n] : n < 100 ? tens[Math.floor(n / 10)] + (n % 10 ? ` ${ones[n % 10]}` : "") : `one hundred${n % 100 ? ` and ${word(n % 100)}` : ""}`);
    const wrong = Array.from({ length: 199 }, (_, k) => k + 1).flatMap((n) => [
      check(`Sugar is now ${word(n)} rupees a kilo`, [sugar], { price: n }),
      check(`I restocked ${word(n)} kilos of sugar`, [sugar], { stock: n }),
    ]).filter(Boolean);
    expect(wrong).toEqual([]);
  });
});
