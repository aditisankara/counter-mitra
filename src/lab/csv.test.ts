import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("writes a header even with no rows", () => {
    expect(toCsv([], ["a", "b"])).toBe("a,b");
  });

  it("quotes fields with commas, quotes and newlines", () => {
    const rows = [{ a: "hello, world", b: 'say "hi"', c: "line1\nline2" }];
    const csv = toCsv(rows, ["a", "b", "c"]);
    expect(csv).toBe('a,b,c\r\n"hello, world","say ""hi""","line1\nline2"');
  });

  it("renders null/undefined as empty", () => {
    const rows = [{ a: null, b: undefined, c: 0 }];
    expect(toCsv(rows, ["a", "b", "c"])).toBe("a,b,c\r\n,,0");
  });
});
