import { describe, expect, it } from "vitest";
import {
  hashShopKey,
  parseDemoShopKeys,
  validateCatalogueItem,
  validateBootstrapHistory,
  validateDeleteMutation,
  validateItemMutation,
  validatePriceMutation,
} from "./catalogue.mjs";

describe("demo shop configuration", () => {
  it("parses multiple isolated shops", () => {
    expect(parseDemoShopKeys("shop-one=secret-one,shop-two=secret-two")).toEqual([
      { slug: "shop-one", name: "shop one", key: "secret-one" },
      { slug: "shop-two", name: "shop two", key: "secret-two" },
    ]);
  });

  it("hashes keys deterministically without storing the original", () => {
    expect(hashShopKey("secret-one")).toBe(hashShopKey("secret-one"));
    expect(hashShopKey("secret-one")).not.toContain("secret-one");
  });

  it("rejects weak or duplicate demo configuration", () => {
    expect(() => parseDemoShopKeys("shop=short")).toThrow(/at least 8/);
    expect(() => parseDemoShopKeys("shop-one=secret-one,shop-one=secret-two")).toThrow(/Duplicate/);
  });
});

describe("catalogue validation", () => {
  it("accepts the complete client item shape and normalizes aliases", () => {
    expect(validateCatalogueItem({
      id: "75ed7ef7-8390-4a4e-a049-23f58df83c22",
      name: " Sugar ",
      aliases: [" chini ", "chini", 2],
      baseUnit: "kg",
      pricePaise: 4500,
    })).toMatchObject({ name: "Sugar", aliases: ["chini"], baseUnit: "kg", pricePaise: 4500 });
  });

  it("supports the latest bunch unit", () => {
    expect(validateCatalogueItem({ name: "Coriander", baseUnit: "bunch", pricePaise: 2000 }).baseUnit)
      .toBe("bunch");
  });

  it("requires prices to be non-negative integer paise", () => {
    expect(() => validateCatalogueItem({ name: "Sugar", baseUnit: "kg", pricePaise: 45.5 }))
      .toThrow(/pricePaise/);
  });
});

describe("price mutation validation", () => {
  it("requires idempotency and optimistic-concurrency fields", () => {
    expect(validatePriceMutation({
      mutationId: "a45ed213-a1c8-4dab-9f34-238e01f9abf3",
      pricePaise: 4800,
      baseVersion: 3,
    })).toEqual({
      mutationId: "a45ed213-a1c8-4dab-9f34-238e01f9abf3",
      pricePaise: 4800,
      baseVersion: 3,
    });
  });
});

describe("offline catalogue mutation validation", () => {
  const itemId = "75ed7ef7-8390-4a4e-a049-23f58df83c22";
  const mutationId = "a45ed213-a1c8-4dab-9f34-238e01f9abf3";

  it("accepts an idempotent create/upsert", () => {
    expect(validateItemMutation({
      mutationId, baseVersion: 0,
      item: { name: "Sugar", aliases: ["chini"], baseUnit: "kg", pricePaise: 4800 },
    }, itemId)).toMatchObject({ mutationId, baseVersion: 0, item: { id: itemId, pricePaise: 4800 } });
  });

  it("requires a positive version for deletes", () => {
    expect(validateDeleteMutation({ mutationId, baseVersion: 2 })).toEqual({ mutationId, baseVersion: 2 });
    expect(() => validateDeleteMutation({ mutationId, baseVersion: 0 })).toThrow(/positive/);
  });

  it("validates migrated local history against bootstrapped item ids", () => {
    const rows = validateBootstrapHistory([{
      itemId, oldPricePaise: 4500, newPricePaise: 4800, source: "owner-typed",
      mutationId, recordedAt: "2026-12-13T10:00:00.000Z",
    }], new Set([itemId]));
    expect(rows[0]).toMatchObject({ itemId, oldPricePaise: 4500, newPricePaise: 4800 });
    expect(rows[0].recordedAt).toBeInstanceOf(Date);
  });
});
