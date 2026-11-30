import { describe, expect, it } from "vitest";
import { SEED_ITEMS } from "./seed";

describe("seed catalogue", () => {
  it("contains the loose spice demo set with unique names", () => {
    const names = SEED_ITEMS.map((item) => item.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining([
      "Kesar",
      "Cardamom",
      "Black pepper",
      "Clove",
      "Cinnamon",
      "Fennel seeds",
      "Fenugreek seeds",
      "Ajwain",
      "Nutmeg",
      "Mace",
      "Poppy seeds",
      "Sesame seeds",
    ]));
  });

  it("includes English, Hindi, and Kannada aliases for each demo spice", () => {
    const spices = SEED_ITEMS.filter((item) => [
      "Kesar", "Cardamom", "Black pepper", "Clove", "Cinnamon", "Fennel seeds",
      "Fenugreek seeds", "Ajwain", "Nutmeg", "Mace", "Poppy seeds", "Sesame seeds",
    ].includes(item.name));

    for (const spice of spices) {
      expect(spice.aliases.some((alias) => /[a-z]/i.test(alias))).toBe(true);
      expect(spice.aliases.some((alias) => /[\u0900-\u097f]/.test(alias))).toBe(true);
      expect(spice.aliases.some((alias) => /[\u0c80-\u0cff]/.test(alias))).toBe(true);
    }
  });
});
