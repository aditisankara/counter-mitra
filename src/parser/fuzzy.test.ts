import { describe, expect, it } from "vitest";
import { levenshtein, phraseSimilarity, similarity } from "./fuzzy";

describe("levenshtein", () => {
  it("is 0 for equal strings", () => {
    expect(levenshtein("sugar", "sugar")).toBe(0);
  });
  it("counts single edits", () => {
    expect(levenshtein("cheeni", "chini")).toBe(2); // e->i and delete an e
    expect(levenshtein("sugar", "suger")).toBe(1);
    expect(levenshtein("", "abc")).toBe(3);
    expect(levenshtein("kitten", "sitting")).toBe(3);
  });
});

describe("similarity", () => {
  it("is 1 for identical, 0..1 otherwise", () => {
    expect(similarity("tel", "tel")).toBe(1);
    expect(similarity("", "")).toBe(1);
    expect(similarity("aloo", "alu")).toBeGreaterThanOrEqual(0.5);
    expect(similarity("sugar", "oxygen")).toBeLessThan(0.4);
  });
});

describe("phraseSimilarity", () => {
  it("rewards full-phrase matches, not just a shared word", () => {
    const self = phraseSimilarity("mustard oil", "mustard oil");
    const other = phraseSimilarity("mustard oil", "refined oil");
    expect(self).toBe(1);
    expect(other).toBeLessThan(0.75);
    expect(self - other).toBeGreaterThan(0.2);
  });
  it("lets a generic single word match a multiword term fully", () => {
    expect(phraseSimilarity("tel", "mustard oil tel")).toBe(1);
    expect(phraseSimilarity("rice", "basmati rice")).toBe(1);
  });
});
