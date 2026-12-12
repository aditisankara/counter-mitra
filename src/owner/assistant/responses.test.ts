import { describe, expect, it } from "vitest";
import { fallbackAnswer, isGroundedAnswer } from "./responses";
import type { OwnerToolCall, OwnerToolResult } from "./types";
const result: OwnerToolResult = { ok: true, source: "local", sourceDate: "2026-12-11", data: { price: 80, unit: "g" } };
describe("grounding", () => {
  it("accepts supplied numbers", () => expect(isGroundedAnswer("It was ₹80 on 2026-12-11", result, "yesterday?")).toBe(true));
  it("rejects invented numbers", () => expect(isGroundedAnswer("It was ₹90", result, "yesterday?")).toBe(false));
  it("renders a Kannada shop-price answer", () => {
    const call: OwnerToolCall = { id: "1", name: "get_shop_price_at_date", arguments: {} };
    const answer = fallbackAnswer(call, { ...result, data: { item: "ಏಲಕ್ಕಿ", date: "2026-12-11", price: 800, unit: "kg" } }, "kn");
    expect(answer).toContain("ಅಂಗಡಿ ಪಟ್ಟಿ ಬೆಲೆ");
    expect(answer).toContain("₹800");
  });
  it("uses the analytics contract and never prints NaN", () => {
    const call: OwnerToolCall = { id: "2", name: "analyze_mandi_price_history", arguments: {} };
    const answer = fallbackAnswer(call, {
      ...result,
      data: { item: "Onion", unit: "kg", periodDays: 30, stats: { first: 20, latest: 24, percentChange: 20, min: 18, max: 25, median: 22, observations: 12, quality: "moderate", direction: "up" } },
    });
    expect(answer).toContain("₹20");
    expect(answer).toContain("₹24");
    expect(answer).toContain("20%");
    expect(answer).not.toContain("NaN");
  });
  it("fails honestly instead of formatting malformed history", () => {
    const call: OwnerToolCall = { id: "3", name: "analyze_shop_price_history", arguments: {} };
    const answer = fallbackAnswer(call, { ...result, data: { item: "Onion", unit: "kg", periodDays: 30, stats: { first: 20 } } });
    expect(answer).toMatch(/incomplete|cannot calculate/i);
    expect(answer).not.toContain("NaN");
  });
});
