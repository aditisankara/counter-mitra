import { describe, expect, it } from "vitest";
import { matchItem } from "./match";
import { testContext } from "./testUtils";

const { index, threshold } = testContext();
const names = (xs: { name: string }[]) => xs.map((x) => x.name);

describe("matchItem", () => {
  it("matches a clear single item", () => {
    const r = matchItem("cheeni", index, threshold);
    expect(r.best?.name).toBe("Sugar");
    expect(r.multiple).toBe(false);
    expect(r.best?.confidence).toBeGreaterThan(0.8);
  });

  it("tolerates small misspellings", () => {
    expect(matchItem("chini", index, threshold).best?.name).toBe("Sugar");
    expect(matchItem("tamatar", index, threshold).best?.name).toBe("Tomato");
  });

  it("offers several for a generic alias", () => {
    const r = matchItem("tel", index, threshold);
    expect(r.multiple).toBe(true);
    expect(names(r.candidates)).toEqual(
      expect.arrayContaining(["Mustard oil", "Refined oil", "Sunflower oil"]),
    );
  });

  it("does NOT make a specific variant ambiguous", () => {
    const r = matchItem("mustard oil", index, threshold);
    expect(r.multiple).toBe(false);
    expect(r.best?.name).toBe("Mustard oil");
  });

  it("returns nothing below threshold (never guesses)", () => {
    const r = matchItem("helicopter", index, threshold);
    expect(r.best).toBeNull();
    expect(r.candidates).toHaveLength(0);
  });

  it("returns nothing for empty text", () => {
    expect(matchItem("", index, threshold).best).toBeNull();
  });
});
