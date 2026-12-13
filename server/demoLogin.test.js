import { describe, expect, it } from "vitest";
import { issueDemoSession, verifyDemoSession } from "./demoLogin.mjs";

describe("demo login sessions", () => {
  it("accepts an issued token without embedding the shop key", () => {
    const token = issueDemoSession("real-shop-key", "Judge", 1_000);
    expect(token).not.toContain("real-shop-key");
    expect(verifyDemoSession("real-shop-key", token, 2_000)).toMatchObject({ username: "Judge" });
  });
  it("rejects tampering, the wrong secret, and expiry", () => {
    const token = issueDemoSession("key", "Judge", 1_000);
    expect(verifyDemoSession("wrong", token, 2_000)).toBeNull();
    expect(verifyDemoSession("key", `${token}x`, 2_000)).toBeNull();
    expect(verifyDemoSession("key", token, 8 * 86_400_000)).toBeNull();
  });
});
