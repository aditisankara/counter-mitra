import { describe, expect, it } from "vitest";
import { FIRST_CATALOGUE } from "../parser/fixtures/firstCatalogue";
import type { Item } from "../db/types";
import { localName, rupees, searchItems } from "./search";

const items: Item[] = FIRST_CATALOGUE.map((s, i) => ({ ...s, id: i + 1, createdAt: 0, updatedAt: 0 }));
const names = (q: string) => searchItems(items, q).map((i) => i.name);

describe("searchItems", () => {
  it("returns everything for an empty or blank query", () => {
    expect(searchItems(items, "")).toHaveLength(items.length);
    expect(searchItems(items, "  ")).toHaveLength(items.length);
  });
  it("finds every dal", () => {
    expect(names("dal").slice(0, 5)).toEqual(["Toor dal", "Moong dal", "Chana dal", "Urad dal", "Masoor dal"]);
    expect(names("dal")).not.toContain("Gram flour"); // kaDALe hittu
  });
  it("matches any saved language, ignoring case", () => {
    expect(names("चीनी")).toEqual(["Sugar"]); // not Cinnamon (दालचीनी)
    expect(names("CHEENI")).toEqual(["Sugar"]);
    expect(names("ಸಕ್ಕರೆ")).toEqual(["Sugar"]);
  });
  it("falls back to matches inside a word", () => {
    expect(names("asoor")).toEqual(expect.arrayContaining(["Sona Masoori rice", "Masoor dal"]));
  });
  it("returns nothing for an unknown item", () => {
    expect(names("zzz")).toEqual([]);
  });
});

describe("display helpers", () => {
  it("shows a local-script alias when there is one", () => {
    expect(localName(items[0])).toBe("चीनी");
    expect(localName({ ...items[0], aliases: ["chini"] })).toBeNull();
  });
  it("keeps paise and groups thousands", () => {
    expect(rupees(45)).toBe("₹45");
    expect(rupees(37.5)).toBe("₹37.5");
    expect(rupees(2400)).toBe("₹2,400");
  });
});
