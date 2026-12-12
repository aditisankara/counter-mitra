import { describe, expect, it } from "vitest";
import { resolveLookup } from "../counter/resolve";
import { defaultPack } from "../lang/packs/default";
import { universalPack } from "../lang";
import { PARSE_CASES } from "./fixtures/transcripts";
import { buildMatchIndex } from "./match";
import { parse } from "./parse";
import { seedItemsWithIds } from "./testUtils";

// The counter must never speak the price of an item that merely SOUNDS like what
// the customer asked for. Found 2026-12-12: "sabudana" was priced as soap and
// "gobhi" as wheat flour.
const items = seedItemsWithIds();
const pack = universalPack();
const ctx = { pack, index: buildMatchIndex(items, pack), threshold: 0.62 };
const ask = (said: string) => resolveLookup(parse(said, ctx), items, defaultPack);

const NOT_STOCKED = [
  "sabudana", "साबूदाना", "gobhi", "गोभी", "soda", "imli", "इमली", "matar", "मटर", "bhindi", "भिंडी",
  "rajma", "राजमा", "gud", "jaggery", "maida", "मैदा", "chole", "bread", "biscuit", "dahi", "paneer", "shahad",
  "coffee", "badam", "kaju", "kishmish", "peanut", "moongphali", "mooli", "baingan", "palak", "nimbu",
  "shampoo", "surf", "agarbatti", "vinegar", "hing", "sonth", "makhana", "corn flour", "rice flour", "maida flour",
  "coconut", "nariyal", "coconut oil", "butter", "green gram", "soya", "noodles", "ketchup", "pickle", "achar",
  "papad", "vermicelli", "sewai", "dalia", "jowar", "bajra", "ragi", "cloth", "gloves", "soap", "sabun", "साबुन",
  "carrot", "gajar", "cabbage", "capsicum", "banana", "apple", "curd", "cheese", "honey", "phenyl", "broom",
];

describe("items that are not on the list", () => {
  it.each(NOT_STOCKED)("%s never gets a price", (word) => {
    const r = ask(`2 kilo ${word}`);
    expect(r.outcome).toBe("unknown");
    expect(r.priceRupees).toBeNull();
  });
  it("offers a lookalike as a question", () => {
    expect(ask("2 kilo gobhi").guesses?.map((i) => i.name)).toContain("Wheat flour");
  });
});

describe("odd spellings of listed items", () => {
  it.each([["suger", "Sugar"], ["ajwayan", "Ajwain"]])("%s asks \"did you mean %s?\"", (said, name) => {
    const r = ask(said);
    expect(r.priceRupees).toBeNull();
    expect(r.guesses?.map((g) => g.name)).toEqual([name]);
  });
});

describe("spellings that must still answer straight away", () => {
  it.each([
    ["cheeni", "Sugar"], ["chini", "Sugar"], ["cheenee", "Sugar"], ["चीनी", "Sugar"],
    ["pyaj", "Onion"], ["pyaaj", "Onion"], ["pyaz", "Onion"], ["onions", "Onion"],
    ["elaichi", "Cardamom"], ["ilaichi", "Cardamom"], ["elaychi", "Cardamom"], ["cardamon", "Cardamom"], ["इलायची", "Cardamom"],
    ["jira", "Cumin seeds"], ["zeera", "Cumin seeds"], ["tamater", "Tomato"], ["tomatoes", "Tomato"],
    ["aaloo", "Potato"], ["potatoes", "Potato"], ["lasun", "Garlic"], ["garlik", "Garlic"],
    ["dal chini", "Cinnamon"], ["dalchini", "Cinnamon"], ["haldee", "Turmeric powder"], ["dudh", "Milk"],
    ["mustard oil", "Mustard oil"], ["turmeric", "Turmeric powder"], ["egg", "Eggs"],
  ])("%s -> %s", (said, name) => {
    const r = ask(said);
    expect([said, r.outcome, r.item?.name ?? r.guesses?.map((g) => g.name)]).toEqual([said, "answered", name]);
  });

  it("every existing lookup example is a certain match", () => {
    for (const c of PARSE_CASES.filter((x) => x.kind === "lookup" && (x.item || x.multiple))) {
      expect([c.input, parse(c.input, ctx).certain]).toEqual([c.input, true]);
    }
  });

  it("every seeded name and alias is a certain match for its own item", () => {
    for (const item of items) for (const term of [item.name, ...item.aliases]) {
      const p = parse(term, ctx);
      expect([term, p.certain, p.candidates.some((c) => c.id === item.id)]).toEqual([term, true, true]);
    }
  });
});
