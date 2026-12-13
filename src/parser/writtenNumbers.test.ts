import { describe, expect, it } from "vitest";
import { resolveLookup } from "../counter/resolve";
import { SEED_ITEMS } from "../db/seed";
import type { Item } from "../db/types";
import { universalPack } from "../lang";
import { defaultPack } from "../lang/packs/default";
import { buildMatchIndex } from "./match";
import { plainNumbers } from "./normalize";
import { parse } from "./parse";

const items: Item[] = SEED_ITEMS.map((s, i) => ({ ...s, id: i + 1, createdAt: 0, updatedAt: 0 }));
const pack = universalPack();
const ctx = { pack, index: buildMatchIndex(items, pack), threshold: 0.62 };
const ask = (said: string) => resolveLookup(parse(said, ctx), items, defaultPack);

describe("amounts the way speech services write them", () => {
  it("half a kilo of cinnamon is not three kilos", () => {
    // A real question, 13 Dec 2026. It was answered ₹1,620 for 3 kg.
    expect(ask("दालचीनी 1/2 किलो।")).toMatchObject({ quantityInBase: 0.5, priceRupees: 270 });
  });

  it.each([
    ["1/2 kg sugar", 0.5], ["1/4 किलो चीनी", 0.25], ["3/4 kg sugar", 0.75], ["1 1/2 kg sugar", 1.5], ["1-1/2 kg sugar", 1.5], ["10 1/2 kg sugar", 10.5],
    ["½ kg sugar", 0.5], ["1½ किलो चीनी", 1.5], ["¼ ಕೆಜಿ ಸಕ್ಕರೆ", 0.25], ["१/२ किलो चीनी", 0.5], ["೧/೨ ಕೆಜಿ ಸಕ್ಕರೆ", 0.5], ["೨ ಕೆಜಿ ಸಕ್ಕರೆ", 2],
    ["0.5 किलो चीनी", 0.5], [".5 kg sugar", 0.5], ["1,000 gram sugar", 1], ["1,500 ग्राम चीनी", 1.5], ["sugar 250 gram", 0.25],
    ["आधा किलो चीनी", 0.5], ["ढाई किलो चीनी", 2.5], ["two hundred fifty gram sugar", 0.25], ["two fifty gram sugar", 0.25], ["twenty five kg sugar", 25],
  ])("%s", (said, kilos) => expect(ask(said).quantityInBase).toBe(kilos));

  it("never adds two numbers together", () => {
    for (const said of ["1 2 kg sugar", "1-2 kg sugar", "2 3 किलो चीनी", "one two kg sugar"]) {
      expect(ask(said).quantityInBase ?? 1).toBeLessThanOrEqual(2);
    }
  });

  it("leaves dates, prices and ranges alone", () => {
    for (const s of ["12/12/2026", "48/-", "13/12", "sugar 48, onion 60", "5/2"]) expect(plainNumbers(s)).toBe(s);
  });
});
