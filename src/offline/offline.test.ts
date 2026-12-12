import { describe, expect, it } from "vitest";
import { localizedName, resolveLookup } from "../counter/resolve";
import { SEED_ITEMS } from "../db/seed";
import type { Item } from "../db/types";
import { responseFor, universalPack } from "../lang";
import { defaultPack } from "../lang/packs/default";
import { buildMatchIndex, parse } from "../parser";
import { decide } from "./decide";
import { arrangePieces, Grammar, type GrammarState } from "./grammar";
import { shopPhrases } from "./phrases";
import { linesToRecord, piecesFor } from "./voiceLines";

const items: Item[] = SEED_ITEMS.map((s, i) => ({ ...s, id: i + 1, createdAt: 0, updatedAt: 0 }));
const pack = universalPack();
const ctx = { pack, index: buildMatchIndex(items, pack), threshold: 0.62 };
const ask = (said: string) => resolveLookup(parse(said, ctx), items, defaultPack);

describe("the sentences offline voice listens for", () => {
  // One piece per letter, so every sentence can be spelled.
  const shape = { start: [0, 1, 2], parts: [
    { words: ["anna"], then: [1, 2] }, { words: ["half kilo"], then: [2] }, { words: ["rava", "idli rava"], then: [3], end: true }, { words: ["eshtu"], then: [], end: true },
  ] };
  const vocab = ["<pad>", "▁", ..."abcdefghijklmnopqrstuvwxyz", "▁rava", "ra", "va"];
  const g = new Grammar(arrangePieces(vocab), shape);
  const reads = (text: string) => {
    let at: GrammarState | null = g.start;
    for (const ch of text.replace(/ /g, "▁")) {
      let to: GrammarState | null = null;
      if (at) g.next(at, (id, s) => { if (vocab[id] === ch) to = s; });
      at = to;
    }
    return at !== null && g.canEnd(at);
  };
  it.each(["rava", "idli rava", "half kilo rava", "rava eshtu", "anna half kilo idli rava eshtu", "anna rava"])("allows %s", (t) => expect(reads(t)).toBe(true));
  it.each(["", "half kilo", "anna", "sugar", "rava rava", "eshtu", "rav"])("does not accept '%s'", (t) => expect(reads(t)).toBe(false));

  it.each(["kn", "hi", "en"])("every %s way of asking is understood as a question about the item", (lang) => {
    const p = shopPhrases(items, lang);
    const onion = localizedName(items.find((i) => i.name === "Onion")!, lang);
    const asked = [...p.openers.map((o) => `${o} ${onion}`), ...p.amounts.map((a) => `${a} ${onion}`), ...p.questions.map((q) => `${onion} ${q}`)];
    const wrong = asked.filter((t) => { const r = ask(t); return r.outcome !== "answered" || r.item?.name !== "Onion"; });
    expect(wrong).toEqual([]);
  });

  it.each(["kn", "hi", "en"])("the %s things a shop may not list never get a price", (lang) => {
    const names = new Set(items.flatMap((i) => [i.name, ...i.aliases, i.name.toLowerCase()]));
    const others = shopPhrases(items, lang).items.filter((w) => !names.has(w) && !names.has(w[0].toUpperCase() + w.slice(1)));
    expect(others.length).toBeGreaterThan(30);
    expect(others.filter((w) => ask(w).priceRupees !== null)).toEqual([]);
  });
});

describe("how sure it has to be", () => {
  const itemOf = (t: string) => ({ jeera: "1", rai: "2", lai: "3" })[t.split(" ")[0]] ?? null;
  const heard = (free: string, ...fitted: [string, number][]) => ({ free, language: "hi", fitted: fitted.map(([text, gap]) => ({ text, gap })) });
  it("answers when the shop's word fits well", () => expect(decide(heard("zeera", ["jeera", 2]), itemOf)).toEqual({ text: "jeera" }));
  it("asks when it fits only roughly", () => expect(decide(heard("zira", ["jeera", 10]), itemOf).maybe).toEqual(["jeera"]));
  it("asks which one when two items are as likely", () => expect(decide(heard("xai", ["lai", 1], ["rai", 2]), itemOf).maybe).toEqual(["lai", "rai"]));
  it("keeps what was heard when nothing fits", () => expect(decide(heard("hello", ["jeera", 30]), itemOf)).toEqual({ text: "hello" }));
  it("keeps a word the shop does not list", () => expect(decide(heard("kheera", ["kheera", 0], ["jeera", 1]), itemOf)).toEqual({ text: "kheera" }));
});

describe("recorded replies", () => {
  describe.each(["kn", "hi", "en"])("%s", (lang) => {
    const shop = items.map((i) => ({ name: localizedName(i, lang), price: i.pricePerUnit, unit: i.baseUnit }));
    const lines = new Set(linesToRecord(lang, shop));
    const has = (l: string) => lines.has(l);
    const p = responseFor(lang, { phrases: defaultPack.phrases, ttsLocales: [] }).phrases;
    const say = (t: string, item: string, price: number, unit = "") => t.replace("{item}", item).replace("{price}", String(price)).replace("{unit}", unit);

    it("says every item's shipped price in one go", () => {
      for (const i of shop) expect(piecesFor(say(p.perUnit, i.name, i.price, i.unit), lang, has)).toHaveLength(1);
    });
    it("can say any price up to 9999 for any item", () => {
      for (let n = 1; n <= 9999; n++) {
        const pieces = piecesFor(say(p.price, shop[0].name, n), lang, has);
        expect([n, pieces?.[0], pieces?.every((x) => x !== null && has(x))]).toEqual([n, shop[0].name, true]);
      }
    });
    it("says a changed price per unit", () => expect(piecesFor(say(p.perUnit, shop[0].name, 1234, "kg"), lang, has)).toHaveLength(5));
    it("still says the price of an item the owner added", () => expect(piecesFor(say(p.price, "Zzz", 45), lang, has)?.[0]).toBeNull());
    it("says the short replies and questions", () => {
      for (const t of [p.unknown, p.sayAgain, p.chooseVariant, `${shop[0].name}?`]) expect(piecesFor(t, lang, has)).toHaveLength(1);
    });
  });
  it("joins the number in the right order", () => {
    const all = () => true;
    const only = (l: string) => l !== "ಸಕ್ಕರೆ, ಪ್ರತಿ kg 1234 ರೂಪಾಯಿ" && all();
    expect(piecesFor("ಸಕ್ಕರೆ, ಪ್ರತಿ kg 1234 ರೂಪಾಯಿ", "kn", only)).toEqual(["ಸಕ್ಕರೆ", "ಪ್ರತಿ kg", "ಒಂದು ಸಾವಿರದ", "ಇನ್ನೂರ", "34 ರೂಪಾಯಿ"]);
  });
});
