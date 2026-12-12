import { describe, expect, it } from "vitest";
import { normalizeQuotedPrice, resolveOwnerDate } from "./tools";

describe("owner assistant tool helpers", () => {
  it("resolves yesterday without accepting arbitrary date text", () => {
    const result = resolveOwnerDate("yesterday", new Date("2026-12-12T10:00:00"));
    expect(result?.label).toBe("2026-12-11");
    expect(resolveOwnerDate("last sometime")).toBeNull();
  });

  it("normalizes quoted prices to an item's base unit", () => {
    expect(normalizeQuotedPrice(80, 100, "g", "g")).toBe(0.8);
    expect(normalizeQuotedPrice(80, 100, "g", "kg")).toBe(800);
    expect(normalizeQuotedPrice(10, 0, "g", "kg")).toBeNull();
  });
});
