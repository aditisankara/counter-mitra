import { describe, expect, it } from "vitest";
import type { Item } from "../db/types";
import { pickSuggestion } from "./llmResolver";

const items: Item[] = [
  { id: 1, name: "Sugar", aliases: [], baseUnit: "kg", pricePerUnit: 45, variantGroup: null, createdAt: 0, updatedAt: 0 },
  { id: 2, name: "Rice", aliases: [], baseUnit: "kg", pricePerUnit: 70, variantGroup: null, createdAt: 0, updatedAt: 0 },
];

describe("pickSuggestion", () => {
  it("accepts a valid, confident id that exists", () => {
    expect(pickSuggestion({ itemId: 2, confidence: 0.8 }, items)).toEqual({ itemId: 2, confidence: 0.8 });
  });
  it("rejects null / low confidence / unknown id", () => {
    expect(pickSuggestion({ itemId: null, confidence: 0.9 }, items)).toBeNull();
    expect(pickSuggestion({ itemId: 1, confidence: 0.3 }, items)).toBeNull();
    expect(pickSuggestion({ itemId: 99, confidence: 0.9 }, items)).toBeNull();
    expect(pickSuggestion({ confidence: 0.9 }, items)).toBeNull();
  });
});
