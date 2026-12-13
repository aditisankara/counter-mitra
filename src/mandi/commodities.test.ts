import { describe, expect, it } from "vitest";
import { SEED_ITEMS } from "../db/seed";
import {
  COMMODITY_BY_ITEM,
  commodityForItem,
  keyForCommodity,
  normalizeCommodity,
  priceForMapping,
} from "./commodities";

describe("commodity mapping", () => {
  it("maps a known seed item", () => {
    const m = commodityForItem("Sugar");
    expect(m?.key).toBe("sugar");
  });

  it("returns null for an unmapped (e.g. branded/packaged) item", () => {
    expect(commodityForItem("Soap bar")).toBeNull();
    expect(commodityForItem("Totally Unknown Thing")).toBeNull();
  });

  it("only references real seed item names (no typos in keys)", () => {
    const seedNames = new Set(SEED_ITEMS.map((s) => s.name));
    for (const name of Object.keys(COMMODITY_BY_ITEM)) {
      expect(seedNames.has(name), `mapping key "${name}" is not a seed item`).toBe(true);
    }
  });
});

describe("priceForMapping", () => {
  const records = [
    { commodity: "Sugar", modalPrice: 3800 },
    { commodity: "Arhar (Tur/Red Gram)(Whole)", modalPrice: 7200 },
    { commodity: "Onion", modalPrice: 1500 },
  ];

  it("matches by substring token, not exact name", () => {
    expect(priceForMapping(COMMODITY_BY_ITEM["Toor dal"], records)).toBe(7200);
  });

  it("matches a simple name", () => {
    expect(priceForMapping(COMMODITY_BY_ITEM["Onion"], records)).toBe(1500);
  });

  it("returns null when no record matches", () => {
    expect(priceForMapping(COMMODITY_BY_ITEM["Ginger"], records)).toBeNull();
  });
});

describe("names that contain each other", () => {
  const price = (item: string, ...names: string[]) => priceForMapping(COMMODITY_BY_ITEM[item], names.map((commodity, i) => ({ commodity, modalPrice: i + 1 })));
  it("does not take turmeric for toor dal", () => {
    expect(keyForCommodity("Turmeric")).toBe("turmeric");
    expect(price("Toor dal", "Turmeric", "Arhar (Tur/Red Gram)(Whole)")).toBe(2);
    expect(price("Toor dal", "Turmeric")).toBeNull();
  });
  it.each([["Potato", "Sweet Potato"], ["Red chilli powder", "Green Chilli"], ["Onion", "Onion Green"], ["Coriander powder", "Coriander(Leaves)"], ["Basmati", "Price index"]])(
    "%s is not %s", (item, other) => expect(price(item, other)).toBeNull());
  it("prefers rice to paddy", () => expect(price("Basmati", "Paddy(Dhan)(Common)", "Rice")).toBe(2));
});

describe("normalizeCommodity", () => {
  it("lowercases and collapses whitespace", () => {
    expect(normalizeCommodity("  Red   Gram ")).toBe("red gram");
  });
});
