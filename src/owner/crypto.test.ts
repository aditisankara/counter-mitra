import { describe, expect, it } from "vitest";
import { makePin, randomSalt, verifyPin } from "./crypto";

describe("PIN hashing", () => {
  it("verifies the correct PIN and rejects a wrong one", async () => {
    const { hash, salt } = await makePin("1947");
    expect(await verifyPin("1947", hash, salt)).toBe(true);
    expect(await verifyPin("0000", hash, salt)).toBe(false);
  });

  it("uses a random salt so two hashes of the same PIN differ", async () => {
    const a = await makePin("1234");
    const b = await makePin("1234");
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
    expect(await verifyPin("1234", a.hash, a.salt)).toBe(true);
  });

  it("returns false when no PIN is set", async () => {
    expect(await verifyPin("1234", null, null)).toBe(false);
  });

  it("randomSalt yields hex of the requested length", () => {
    expect(randomSalt(16)).toMatch(/^[0-9a-f]{32}$/);
  });
});
