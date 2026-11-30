import { describe, expect, it } from "vitest";
import { parse } from "./parse";
import { testContext } from "./testUtils";
import { PARSE_CASES } from "./fixtures/transcripts";

const ctx = testContext();

describe("parse (fixtures)", () => {
  for (const c of PARSE_CASES) {
    it(`${c.kind}: "${c.input}"`, () => {
      const r = parse(c.input, ctx);
      expect(r.kind).toBe(c.kind);

      if (c.item) expect(r.matched?.name).toBe(c.item);
      if (c.multiple) {
        expect(r.multiple).toBe(true);
        if (c.anyOf) {
          const names = r.candidates.map((x) => x.name);
          for (const want of c.anyOf) expect(names).toContain(want);
        }
      }
      if (c.quantity !== undefined) expect(r.quantity).toBe(c.quantity);
      if (c.unit !== undefined) expect(r.unit).toBe(c.unit);
      if (c.quantityInBase !== undefined) {
        expect(r.quantityInBase).toBeCloseTo(c.quantityInBase as number, 5);
      }
      if (c.price !== undefined) expect(r.price).toBe(c.price);
    });
  }
});

describe("parse (invariants)", () => {
  it("never returns a price for a lookup", () => {
    for (const c of PARSE_CASES.filter((x) => x.kind === "lookup")) {
      expect(parse(c.input, ctx).price).toBeNull();
    }
  });

  it("unknown items yield no match (never guesses a price source)", () => {
    const r = parse("helicopter", ctx);
    expect(r.kind).toBe("unknown");
    expect(r.matched).toBeNull();
  });

  it("keeps itemText for unknown lookups (for missing-item logging)", () => {
    const r = parse("washing machine", ctx);
    expect(r.kind).toBe("unknown");
    expect(r.itemText).toBeTruthy();
  });
});
