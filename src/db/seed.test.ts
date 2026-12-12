import { describe, expect, it } from "vitest";
import { resolveLookup } from "../counter/resolve";
import { universalPack } from "../lang";
import { defaultPack } from "../lang/packs/default";
import { buildMatchIndex } from "../parser/match";
import { parse } from "../parser/parse";
import { SEED_ITEMS } from "./seed";
import type { Item } from "./types";

const items: Item[] = SEED_ITEMS.map((s, i) => ({ ...s, id: i + 1, createdAt: 0, updatedAt: 0 }));
const pack = universalPack();
const ctx = { pack, index: buildMatchIndex(items, pack), threshold: 0.62 };
const ask = (said: string) => {
  const r = resolveLookup(parse(said, ctx), items, defaultPack);
  return { ...r, names: r.item ? [r.item.name] : r.candidates.map((c) => c.name).sort() };
};
const price = (name: string) => items.find((i) => i.name === name)!.pricePerUnit;

/** How many items carry each name. Shared names must ask which one. */
const owners = new Map<string, string[]>();
for (const it of items) for (const t of it.aliases) owners.set(t, [...(owners.get(t) ?? []), it.name]);

describe("seed catalogue", () => {
  it("has 86 uniquely named items with a price", () => {
    expect(new Set(items.map((i) => i.name)).size).toBe(86);
    expect(items.every((i) => i.pricePerUnit > 0)).toBe(true);
  });

  it("names every item in Hindi, Kannada and Latin letters", () => {
    for (const it of items) for (const script of [/[a-z]/i, /[\u0900-\u097f]/, /[\u0c80-\u0cff]/]) {
      expect([it.name, it.aliases.some((a) => script.test(a))]).toEqual([it.name, true]);
    }
  });

  it("answers every item's own names, and asks when a name is shared", () => {
    const wrong: unknown[] = [];
    for (const it of items) for (const term of [it.name, ...it.aliases]) {
      const r = ask(term);
      const shared = owners.get(term) ?? [it.name];
      const ok = shared.length > 1
        ? r.outcome === "multiple" && shared.every((n) => r.names.includes(n))
        : r.outcome === "answered" && r.names[0] === it.name;
      if (!ok) wrong.push([it.name, term, r.outcome, r.names]);
    }
    expect(wrong).toEqual([]);
  });
});

describe("everyday words", () => {
  it.each([
    ["atta", "Wheat flour"], ["do kilo aata", "Wheat flour"], ["chana dal", "Chana dal"], ["ragi", "Ragi"],
    ["nariyal", "Coconut"], ["gud", "Jaggery block"], ["kaju", "Cashew whole"], ["chane ki dal", "Chana dal"],
    ["half kg green gram", "Green gram"], ["500 gram green gram", "Green gram"], ["200 gram gram flour", "Besan"],
    ["hesaru kaalu", "Green gram"], ["ek kilo hesaru kaalu", "Green gram"], ["tomatoes", "Tomato"], ["egg", "Eggs"],
  ])("%s -> %s", (said, name) => {
    const r = ask(said);
    expect([r.outcome, r.names]).toEqual(["answered", [name]]);
  });

  it.each([
    ["chawal", 6], ["rice", 6], ["sona masoori", 3], ["rava", 4], ["suji", 4], ["dal", 5], ["poha", 2],
    ["namak", 2], ["dhaniya", 3], ["lal mirch", 3], ["mirch", 4],
  ])("%s asks which of %i", (said, count) => {
    const r = ask(said);
    expect([r.outcome, r.names.length]).toEqual(["multiple", count]);
  });
});

describe("quantities", () => {
  it("keeps gram as a weight when it follows a number", () => {
    expect(ask("500 gram green gram").priceRupees).toBe(Math.round(price("Green gram") / 2));
    expect(ask("250 gram jeera").priceRupees).toBe(Math.round(price("Jeera") / 4));
  });
  it("prices by the bunch", () => {
    expect(ask("2 bunch coriander leaves").priceRupees).toBe(2 * price("Coriander leaves"));
  });
  it.each([["half kg lemon", "Lemon"], ["100 gram coriander leaves", "Coriander leaves"], ["1 kg eggs", "Eggs"]])(
    "%s gives the normal price, since the unit does not fit", (said, name) => {
      expect(ask(said).priceRupees).toBe(price(name));
    });
});

// What the live speech service actually returned on 2026-12-12 (test audio).
describe("real transcripts", () => {
  it.each([
    ["आधा किलो चिरोटी रवा।", "Chiroti rava"], ["1 किलो साबुदाणा.", "Sabudana"], ["2 किलो कुल्थी।", "Horse gram"],
    ["1 ಕಿಲೋ ಹುರಿಗಡಲೆ.", "Fried gram"], ["2 ಕಿಲೋ ಹೆಸರುಕಾಳು.", "Green gram"], ["अर्ध किलो बंसी रवे।", "Bansi rava"],
    ["ಕೊತ್ತಂಬರಿ ಸೊಪ್ಪು.", "Coriander leaves"], ["1 किलो इडली रवा.", "Idli rava"], ["Half kilo green gram.", "Green gram"],
    ["1.5 kg atta.", "Wheat flour"],
  ])("%s -> %s", (said, name) => {
    const r = ask(said);
    expect([r.outcome, r.names]).toEqual(["answered", [name]]);
  });
  it("still reads decimals", () => expect(ask("1.5 kg sugar.").quantityInBase).toBe(1.5));
});

describe("asking in a full sentence", () => {
  it.each([
    // Togari bele, as the speech service wrote it down.
    ["ತೊಗರಿ ಬೆಳೆ.", "Toor dal"], ["1 ಕಿಲೋ ತೊಗರಿಬೇಳೆ.", "Toor dal"], ["ತೊಗರಿ ಬೆಲೆ ಎಷ್ಟು?", "Toor dal"],
    ["ಅರ್ಧ ಕೆಜಿ ತೊಗರಿ ಬೀಳೆ ಬೆಲೆ ಎಷ್ಟು?", "Toor dal"], ["0.5 kg ತೊಗರಿ ಬೀಳೆ ಬೆಲೆ ಎಷ್ಟು?", "Toor dal"], ["Togari bele eshtu?", "Toor dal"],
    ["Togari ballet.", "Toor dal"], ["1 kg Togari Bille.", "Toor dal"], ["togari bale", "Toor dal"],
    ["ಹೆಸರು ಬೆಳೆ ಎಷ್ಟು", "Moong dal"], ["ಕಡಲೆ ಬೆಳೆ ಬೇಕು", "Chana dal"], ["ಉದ್ದಿನ ಬೆಳೆ ಕೊಡಿ", "Urad split"],
    // Other ways to ask.
    ["ಸಕ್ಕರೆ ಬೆಲೆ ಎಷ್ಟು?", "Sugar"], ["ಈರುಳ್ಳಿ ಎಷ್ಟು", "Onion"], ["sakkare bele eshtu", "Sugar"], ["ಬೆಲ್ಲ ಎಷ್ಟು", "Jaggery block"],
    ["प्याज़ का भाव क्या है?", "Onion"], ["चीनी कितने की है?", "Sugar"], ["चीनी का रेट क्या है", "Sugar"], ["आलू का दाम बताओ", "Potato"],
    ["चीनी कितना", "Sugar"], ["एक किलो चीनी कितने का है", "Sugar"], ["2 किलो आलू का रेट क्या है?", "Potato"], ["मुझे आधा किलो जीरा चाहिए", "Jeera"],
    ["aloo ka rate kya hai", "Potato"], ["pyaaz ka bhav", "Onion"], ["2 kilo aloo ka rate", "Potato"], ["what is the rate of sugar", "Sugar"],
    ["how much is 2 kg sugar?", "Sugar"], ["price of toor dal", "Toor dal"],
  ])("%s -> %s", (said, name) => {
    const r = ask(said);
    expect([said, r.outcome, r.names]).toEqual([said, "answered", [name]]);
  });
  it("keeps the quantity", () => {
    expect(ask("ಅರ್ಧ ಕೆಜಿ ತೊಗರಿ ಬೀಳೆ ಬೆಲೆ ಎಷ್ಟು?").quantityInBase).toBe(0.5);
    expect(ask("2 किलो आलू का रेट क्या है?").quantityInBase).toBe(2);
  });
  it.each([["पाव किलो जीरा", 0.25], ["डेढ़ किलो आटा", 1.5], ["ढाई किलो आलू", 2.5], ["तीन किलो प्याज़", 3], ["सवा किलो चीनी", 1.25],
    ["ढाई सौ ग्राम जीरा", 0.25], ["पचास ग्राम जीरा", 0.05], ["two hundred and fifty gram jeera", 0.25],
    ["ಇನ್ನೂರ ಐವತ್ತು ಗ್ರಾಂ ಜೀರಿಗೆ", 0.25], ["ಐನೂರು ಗ್ರಾಂ ಸಕ್ಕರೆ", 0.5],
    ["ಎರಡು ಕಿಲೋ ಸಕ್ಕರೆ", 2], ["ಕಾಲು ಕಿಲೋ ಜೀರಿಗೆ", 0.25], ["ಅರ್ಧ ಕಿಲೋ ಹೆಸರು ಕಾಳು", 0.5]])("%s is %s kg", (said, kg) => {
    const r = ask(said);
    expect([said, r.outcome, r.quantityInBase]).toEqual([said, "answered", kg]);
  });
  it("does not take the polite \"do\" for the number two", () => {
    for (const said of ["चीनी दे दो", "cheeni ka rate bata do"]) expect([said, ask(said).names, ask(said).quantityInBase]).toEqual([said, ["Sugar"], null]);
    expect(ask("दो किलो चीनी दे दो").quantityInBase).toBe(2);
  });
  it.each(["aloo ka rate 30 rupaye", "sugar is now 48", "ಸಕ್ಕರೆ ಬೆಲೆ 48", "cheeni ka rate 50"])("%s is still a price change", (said) => {
    expect(parse(said, ctx).kind).toBe("update");
  });
});

describe("things the shop does not list", () => {
  it.each([
    "oil", "tel", "तेल", "sunflower oil", "coconut oil", "mustard oil", "ghee", "doodh", "दूध", "milk", "dahi", "paneer", "butter",
    "soap", "sabun", "साबुन", "shampoo", "surf", "agarbatti", "maachis", "biscuit", "bread", "noodles", "ketchup", "pickle", "papad",
    "dalia", "bajra", "soya", "vermicelli", "hing", "kesar", "jaiphal", "javitri", "shahad", "honey", "soda", "vinegar",
    "gobhi", "गोभी", "bhindi", "भिंडी", "gajar", "palak", "baingan", "mooli", "carrot", "cabbage", "banana", "apple",
    "ಸೋಪು", "खीरा", "कल आना",
    "pista", "akhrot", "walnut", "anjeer", "makhana", "munakka", "cloth", "gloves", "broom", "phenyl", "cheese", "curd",
  ])("%s never gets a price", (word) => {
    const r = ask(`2 kilo ${word}`);
    expect([word, r.outcome, r.priceRupees, r.names]).toEqual([word, "unknown", null, []]);
  });
});
