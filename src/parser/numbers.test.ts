import { describe, expect, it } from "vitest";
import { defaultPack } from "../lang/packs/default";
import { buildLexicon } from "./lexicon";
import {
  combineQuantity,
  composeNumber,
  extractNumeric,
  toBaseQuantity,
  unitFactor,
} from "./numbers";
import { tokenize } from "./normalize";
import { normalize } from "./normalize";

const lex = buildLexicon(defaultPack);
const toks = (s: string) => tokenize(normalize(s, defaultPack));

describe("composeNumber", () => {
  it("composes English number words", () => {
    expect(composeNumber(["forty", "eight"], lex)).toBe(48);
    expect(composeNumber(["two", "hundred", "fifty"], lex)).toBe(250);
    expect(composeNumber(["one", "hundred"], lex)).toBe(100);
  });
  it("handles digits and mixes", () => {
    expect(composeNumber(["48"], lex)).toBe(48);
    expect(composeNumber(["2", "hundred"], lex)).toBe(200);
    expect(composeNumber(["2.5"], lex)).toBe(2.5);
  });
  it("returns null when not a number", () => {
    expect(composeNumber(["cheeni"], lex)).toBeNull();
  });
});

describe("extractNumeric", () => {
  it("pulls fraction + unit, leaves item words", () => {
    expect(extractNumeric(toks("paav kg cheeni"), lex)).toEqual({
      numbers: [], fraction: 0.25, unit: "kg", remainder: ["cheeni"],
    });
  });
  it("pulls a digit quantity + unit", () => {
    expect(extractNumeric(toks("500 gram sugar"), lex)).toEqual({
      numbers: [500], fraction: null, unit: "g", remainder: ["sugar"],
    });
  });
  it("composes multiword numbers", () => {
    const r = extractNumeric(toks("forty eight rupees"), lex);
    expect(r.numbers).toEqual([48]);
  });
});

describe("combineQuantity", () => {
  it("uses the count, the fraction, or their sum", () => {
    expect(combineQuantity([2], null)).toBe(2);
    expect(combineQuantity([], 0.25)).toBe(0.25);
    expect(combineQuantity([1], 0.5)).toBe(1.5);
    expect(combineQuantity([], null)).toBeNull();
  });
});

describe("unit conversion", () => {
  it("converts within a dimension, null across", () => {
    expect(unitFactor("g", "kg")).toBe(0.001);
    expect(unitFactor("kg", "g")).toBe(1000);
    expect(unitFactor("g", "g")).toBe(1);
    expect(unitFactor("dozen", "piece")).toBe(12);
    expect(unitFactor("litre", "kg")).toBeNull();
  });
  it("to base quantity", () => {
    expect(toBaseQuantity(500, "g", "kg")).toBe(0.5);
    expect(toBaseQuantity(0.5, "kg", "g")).toBe(500);
    expect(toBaseQuantity(2, null, "kg")).toBe(2);
    expect(toBaseQuantity(null, "kg", "kg")).toBeNull();
  });
});
