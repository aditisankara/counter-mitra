import { describe, expect, it } from "vitest";
import { defaultPack } from "../lang/packs/default";
import { parse } from "../parser";
import { seedItemsWithIds, testContext } from "../parser/testUtils";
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
