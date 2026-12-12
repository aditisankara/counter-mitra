import { describe, expect, it } from "vitest";
import {
  hashShopKey,
  parseDemoShopKeys,
  validateCatalogueItem,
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
