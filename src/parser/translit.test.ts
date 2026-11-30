import { describe, expect, it } from "vitest";
import { hasDevanagari, transliterate } from "./translit";
import { similarity } from "./fuzzy";

describe("hasDevanagari", () => {
  it("detects Devanagari", () => {
    expect(hasDevanagari("चीनी")).toBe(true);
    expect(hasDevanagari("cheeni")).toBe(false);
    expect(hasDevanagari("2 kg sugar")).toBe(false);
  });
});

describe("transliterate", () => {
  it("passes Latin/ASCII through unchanged", () => {
    expect(transliterate("2 kg mustard oil")).toBe("2 kg mustard oil");
  });

  it("romanises common kirana words close to their spellings", () => {
    // Approximate scheme — assert it lands NEAR the romanised form.
    expect(similarity(transliterate("नमक"), "namak")).toBeGreaterThan(0.75);
    expect(similarity(transliterate("दूध"), "doodh")).toBeGreaterThan(0.75);
    expect(similarity(transliterate("तेल"), "tel")).toBeGreaterThan(0.7);
    expect(similarity(transliterate("चीनी"), "cheeni")).toBeGreaterThan(0.65);
    expect(similarity(transliterate("आलू"), "aloo")).toBeGreaterThan(0.75);
  });

  it("handles virama (half consonants) and matras", () => {
    // प्याज -> roughly "pyaaj/pyaz"
    expect(similarity(transliterate("प्याज"), "pyaaz")).toBeGreaterThan(0.6);
  });
});
