import { describe, expect, it } from "vitest";
import { defaultPack } from "../lang/packs/default";
import { parse } from "../parser";
import { seedItemsWithIds, testContext } from "../parser/testUtils";
import { responseFor } from "../lang";
import { linesToRecord } from "../offline/voiceLines";
import { fillPhrase, isRetry, resolveLookup, resolveTap } from "./resolve";

const ctx = testContext();
const items = seedItemsWithIds();
const sugar = items.find((i) => i.name === "Sugar")!; // pricePerUnit 45

const resolveText = (t: string) => resolveLookup(parse(t, ctx), items, defaultPack);

describe("fillPhrase", () => {
  it("fills placeholders and trims", () => {
    expect(fillPhrase("{item}, {price} rupees", { item: "Sugar", price: 45 })).toBe(
      "Sugar, 45 rupees",
    );
    expect(fillPhrase("{item} per {unit}", { item: "Milk", unit: "litre" })).toBe(
      "Milk per litre",
    );
  });
});

describe("resolveLookup", () => {
  it("answers a quantity lookup with price from the list, rounded", () => {
    const r = resolveText("paav kg cheeni"); // 0.25 * 45 = 11.25 -> 11
    expect(r.outcome).toBe("answered");
    expect(r.item?.name).toBe("Sugar");
    expect(r.priceRupees).toBe(11);
    expect(r.quantityLabel).toBe("0.25 kg");
  });

  it("gives the per-unit price when no quantity", () => {
    const r = resolveText("cheeni");
    expect(r.outcome).toBe("answered");
    expect(r.priceRupees).toBe(45);
    expect(r.quantityLabel).toBeNull();
    expect(r.phrase).toContain("per kg");
  });

  it("rounds half-rupees to nearest", () => {
    expect(resolveText("half kg sugar").priceRupees).toBe(23); // 22.5 -> 23
  });

  it("offers several candidates for a generic term", () => {
    const r = resolveText("tel");
    expect(r.outcome).toBe("multiple");
    expect(r.candidates.length).toBeGreaterThanOrEqual(2);
  });

  it("returns unknown for an item not in the list (never guesses a price)", () => {
    const r = resolveText("helicopter");
    expect(r.outcome).toBe("unknown");
    expect(r.priceRupees).toBeNull();
    expect(r.item).toBeNull();
  });
});

describe("resolveTap", () => {
  it("gives the per-unit price, outcome tap", () => {
    const r = resolveTap(sugar, defaultPack);
    expect(r.outcome).toBe("tap");
    expect(r.priceRupees).toBe(45);
  });
});

describe("isRetry", () => {
  it("flags the same query within 10s", () => {
    expect(isRetry("cheeni", 1000, { normalized: "cheeni", at: 6000 })).toBe(true);
    expect(isRetry("cheeni", 1000, { normalized: "cheeni", at: 20000 })).toBe(false);
    expect(isRetry("cheeni", 1000, { normalized: "namak", at: 3000 })).toBe(false);
    expect(isRetry(null, null, { normalized: "cheeni", at: 3000 })).toBe(false);
  });
});

describe("a price the owner has not checked", () => {
  const sugar = items.find((i) => i.name === "Sugar")!;
  const kannada = responseFor("kn", { phrases: defaultPack.phrases, ttsLocales: [] }).phrases;
  const hindi = responseFor("hi", { phrases: defaultPack.phrases, ttsLocales: [] }).phrases;

  it("is said and shown as not checked, with the price itself untouched", () => {
    const r = resolveTap({ ...sugar, confirmed: false }, defaultPack);
    expect(r.priceRupees).toBe(sugar.pricePerUnit);
    expect(r.phrase).toBe(resolveTap(sugar, defaultPack).phrase); // the price line keeps its recording
    expect(r.unchecked).toBe("Price not checked by owner.");
  });

  it("has its own line in Kannada and Hindi", () => {
    const pack = (phrases: typeof defaultPack.phrases) => ({ ...defaultPack, phrases });
    expect(resolveTap({ ...sugar, confirmed: false }, pack(kannada), "kn").unchecked).toBe(kannada.unchecked);
    expect(resolveTap({ ...sugar, confirmed: false }, pack(hindi), "hi").unchecked).toBe(hindi.unchecked);
    expect(new Set([defaultPack.phrases.unchecked, kannada.unchecked, hindi.unchecked]).size).toBe(3);
  });

  it("is not marked once confirmed, nor when the field is missing (the owner's own)", () => {
    expect(resolveTap({ ...sugar, confirmed: true }, defaultPack).unchecked).toBeUndefined();
    expect(resolveTap(sugar, defaultPack).unchecked).toBeUndefined();
  });

  it("is in the lines to record for each language", () => {
    for (const lang of ["en", "hi", "kn"]) {
      expect(linesToRecord(lang, [])).toContain(responseFor(lang, { phrases: defaultPack.phrases, ttsLocales: [] }).phrases.unchecked);
    }
  });
});
