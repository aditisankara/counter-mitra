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
});
