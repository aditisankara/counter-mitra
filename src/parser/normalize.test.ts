import { describe, expect, it } from "vitest";
import { normalize, tokenize } from "./normalize";
import { defaultPack } from "../lang/packs/default";

const n = (s: string) => normalize(s, defaultPack);

describe("normalize", () => {
  it("lowercases and collapses whitespace", () => {
    expect(n("  Sugar   PLEASE ")).toBe("sugar please");
  });
  it("drops punctuation but keeps decimals", () => {
    expect(n("sugar, 2.5 kg!")).toBe("sugar 2.5 kg");
  });
  it("converts Devanagari digits to ASCII", () => {
    expect(n("५०० ग्राम")).toContain("500");
  });
  it("transliterates Devanagari to Latin", () => {
    expect(n("नमक")).not.toMatch(/[ऀ-ॿ]/);
  });
});

describe("tokenize", () => {
  it("splits on whitespace and drops empties", () => {
    expect(tokenize("paav kg cheeni")).toEqual(["paav", "kg", "cheeni"]);
    expect(tokenize("   ")).toEqual([]);
  });
});
