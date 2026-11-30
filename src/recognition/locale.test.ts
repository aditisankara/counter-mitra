import { describe, expect, it } from "vitest";
import { toBcp47 } from "./locale";

describe("toBcp47", () => {
  it("maps known Indian ISO codes to -IN tags", () => {
    expect(toBcp47("hi")).toBe("hi-IN");
    expect(toBcp47("ta")).toBe("ta-IN");
    expect(toBcp47("en")).toBe("en-IN");
  });

  it("passes through tags that already have a region", () => {
    expect(toBcp47("en-US")).toBe("en-US");
    expect(toBcp47("pt-BR")).toBe("pt-BR");
  });

  it("defaults unknown codes to -IN, and empty to the fallback", () => {
    expect(toBcp47("xx")).toBe("xx-IN");
    expect(toBcp47(undefined)).toBe("hi-IN");
    expect(toBcp47("", "en-IN")).toBe("en-IN");
  });
});
