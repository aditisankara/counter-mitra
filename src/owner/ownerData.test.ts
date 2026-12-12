import { describe, expect, it } from "vitest";
import type { Item } from "../db/types";
import {
  parseImport,
  priceChangeEntry,
  serializeExport,
  validateItem,
  validatePriceChange,
} from "./ownerData";

const sugar: Item = {
  id: 1, name: "Sugar", aliases: ["cheeni"], baseUnit: "kg",
  pricePerUnit: 45, variantGroup: null, createdAt: 0, updatedAt: 0,
};

describe("serializeExport / parseImport", () => {
  it("round-trips items", () => {
    const bundle = serializeExport([sugar], [], 123);
    const text = JSON.stringify(bundle);
    const { items } = parseImport(text);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("Sugar");
    expect(items[0].pricePerUnit).toBe(45);
  });

  it("rejects non-JSON and foreign files", () => {
    expect(() => parseImport("{not json")).toThrow(/valid JSON/);
    expect(() => parseImport(JSON.stringify({ app: "other", items: [] }))).toThrow(
      /Counter Mitra/,
    );
    expect(() => parseImport(JSON.stringify({ app: "counter-mitra" }))).toThrow();
  });
  it("rejects malformed imported price history instead of storing NaN", () => {
    const bad = { ...serializeExport([sugar], [], 123), priceHistory: [{ itemId: 1, oldPrice: 45, newPrice: "oops", changedAt: 123, source: "import" }] };
    expect(() => parseImport(JSON.stringify(bad))).toThrow(/new price/);
  });
});

describe("validateItem", () => {
  it("accepts a good item", () => {
    expect(validateItem(sugar).name).toBe("Sugar");
    expect(validateItem({ ...sugar, baseUnit: "g" }).baseUnit).toBe("g");
  });
  it("rejects bad unit / price / name", () => {
    expect(() => validateItem({ ...sugar, baseUnit: "tonne" })).toThrow(/baseUnit/);
    expect(() => validateItem({ ...sugar, pricePerUnit: -5 })).toThrow(/price/);
    expect(() => validateItem({ ...sugar, name: "" })).toThrow(/name/);
  });
  it("defaults aliases to an empty array", () => {
    expect(validateItem({ name: "Salt", baseUnit: "kg", pricePerUnit: 25 }).aliases).toEqual([]);
  });
});

describe("priceChangeEntry", () => {
  it("captures old -> new with source and time", () => {
    const e = priceChangeEntry(sugar, 48, "owner-voice", 999);
    expect(e).toEqual({
      itemId: 1, oldPrice: 45, newPrice: 48, changedAt: 999, source: "owner-voice",
    });
  });
  it("validates a restored history row", () => {
    expect(validatePriceChange({ itemId: 1, oldPrice: 45, newPrice: 48, changedAt: 999, source: "owner-typed" }).newPrice).toBe(48);
  });
});
