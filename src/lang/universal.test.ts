import { describe, expect, it } from "vitest";
import { universalPack } from "./index";
import { buildMatchIndex, parse } from "../parser";
import { seedItemsWithIds } from "../parser/testUtils";
import { PARSE_CASES } from "../parser/fixtures/transcripts";

const pack = universalPack();
const ctx = {
  pack,
  index: buildMatchIndex(seedItemsWithIds(), pack),
  threshold: 0.62,
};

describe("universal pack has the merged vocab", () => {
  it("includes Kannada digits + units + numbers alongside English/Hindi", () => {
    expect(pack.digitMap["೨"]).toBe("2"); // Kannada
    expect(pack.digitMap["२"]).toBe("2"); // Devanagari
    expect(pack.unitWords["ಲೀಟರ್"]).toBe("litre");
    expect(pack.unitWords["kg"]).toBe("kg");
    expect(pack.numberWords["eradu"]).toBe(2);
    expect(pack.numberWords["forty"]).toBe(40);
  });
});

describe("existing fixtures still pass under the universal pack (no regression)", () => {
  for (const c of PARSE_CASES) {
    it(`${c.kind}: "${c.input}"`, () => {
      const r = parse(c.input, ctx);
      expect(r.kind).toBe(c.kind);
      if (c.item) expect(r.matched?.name).toBe(c.item);
      if (c.multiple) expect(r.multiple).toBe(true);
      if (c.quantity !== undefined) expect(r.quantity).toBe(c.quantity);
      if (c.unit !== undefined) expect(r.unit).toBe(c.unit);
    });
  }
});

describe("cross-language works WITHOUT selecting a pack", () => {
  it("Kannada numbers/units parse under the universal pack", () => {
    const r = parse("೨ ಲೀಟರ್ ಹಾಲು", ctx); // 2 litre milk, Kannada script
    expect(r.matched?.name).toBe("Milk");
    expect(r.quantity).toBe(2);
    expect(r.unit).toBe("litre");
  });
  it("romanised Kannada too", () => {
    expect(parse("ondu kilo aalugadde", ctx).matched?.name).toBe("Potato");
  });
  it("and plain English/Hindi still works", () => {
    expect(parse("paav kg cheeni", ctx).matched?.name).toBe("Sugar");
    expect(parse("do kilo aloo", ctx).quantity).toBe(2);
  });
});
