import { describe, expect, it } from "vitest";
import type { Item } from "../../db/types";
import { buildMatchIndex, parse } from "../../parser";
import { seedItemsWithIds } from "../../parser/testUtils";
import { kannadaPack } from "./kannada";

// A couple of items carrying Kannada aliases (as the seed now does).
const items: Item[] = [
  { id: 1, name: "Sugar", aliases: ["cheeni", "ಸಕ್ಕರೆ"], baseUnit: "kg", pricePerUnit: 45, variantGroup: null, createdAt: 0, updatedAt: 0 },
  { id: 2, name: "Milk", aliases: ["doodh", "ಹಾಲು"], baseUnit: "litre", pricePerUnit: 60, variantGroup: null, createdAt: 0, updatedAt: 0 },
];
const ctx = { pack: kannadaPack, index: buildMatchIndex(items, kannadaPack), threshold: 0.62 };

describe("Kannada pack end-to-end", () => {
  it("matches a Kannada-script item (native script survives normalisation)", () => {
    const r = parse("ಸಕ್ಕರೆ", ctx);
    expect(r.kind).toBe("lookup");
    expect(r.matched?.name).toBe("Sugar");
  });

  it("reads a Kannada fraction + unit + item", () => {
    const r = parse("ಅರ್ಧ ಕೆಜಿ ಸಕ್ಕರೆ", ctx); // half kg sugar
    expect(r.kind).toBe("lookup");
    expect(r.matched?.name).toBe("Sugar");
    expect(r.quantity).toBe(0.5);
    expect(r.unit).toBe("kg");
    expect(r.quantityInBase).toBeCloseTo(0.5, 5);
  });

  it("reads Kannada digits + unit", () => {
    const r = parse("೨ ಲೀಟರ್ ಹಾಲು", ctx); // 2 litre milk
    expect(r.matched?.name).toBe("Milk");
    expect(r.quantity).toBe(2);
    expect(r.unit).toBe("litre");
  });
});

describe("romanised Kannada (STT often returns Latin for kn-IN)", () => {
  const seedCtx = {
    pack: kannadaPack,
    index: buildMatchIndex(seedItemsWithIds(), kannadaPack),
    threshold: 0.62,
  };
  it("parses number + unit + item in romanised Kannada", () => {
    const r = parse("ondu kilo aalugadde", seedCtx); // one kilo potato
    expect(r.kind).toBe("lookup");
    expect(r.matched?.name).toBe("Potato");
    expect(r.quantity).toBe(1);
    expect(r.unit).toBe("kg");
    expect(r.quantityInBase).toBe(1);
  });
  it("handles code-mixed units (kg) + romanised fraction", () => {
    expect(parse("ardha kilo sakkare", seedCtx).quantity).toBe(0.5);
    expect(parse("eradu kg akki", seedCtx).multiple).toBe(true);
  });
});
