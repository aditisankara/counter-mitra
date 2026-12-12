import { describe, expect, it } from "vitest";
import { counterTour, ownerTour } from "./steps";
import { captionFor, TOUR_LANGS, tourLang } from "./captions";

describe("counter tour registry", () => {
  it("follows the brief: 7 steps, one live try-it that auto-advances", () => {
    expect(counterTour).toHaveLength(7);
    const live = counterTour.filter((s) => s.live);
    expect(live).toHaveLength(1);
    expect(live[0].advanceOnAnswered).toBe(true);
    // The language is picked before anything is explained.
    expect(counterTour[0].pickLanguage).toBe(true);
    expect(live[0].target).toBe("hold");
    // First and last steps are centred (whole-screen welcome / done).
    expect(counterTour[0].target).toBeNull();
    expect(counterTour[counterTour.length - 1].target).toBeNull();
  });

  it("step ids are unique", () => {
    const ids = counterTour.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("only the live step auto-advances", () => {
    const auto = counterTour.filter((s) => s.advanceOnAnswered);
    expect(auto).toHaveLength(1);
    expect(auto[0].live).toBe(true);
  });
});

describe("captions", () => {
  it("every step caption resolves in every language with a non-empty line", () => {
    for (const lang of TOUR_LANGS) {
      for (const step of [...counterTour, ...ownerTour]) {
        const cap = captionFor(lang, step.caption);
        expect(cap.line.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("the try-it caption carries a spoken example", () => {
    const tryStep = counterTour.find((s) => s.live)!;
    for (const lang of TOUR_LANGS) {
      expect(captionFor(lang, tryStep.caption).example).toBeTruthy();
    }
  });

  it("prefers the language picked in the tour over the reply language", () => {
    expect(tourLang("kn", "hi")).toBe("kn");
    expect(tourLang("en", "hi")).toBe("en");
  });

  it("every language has its own text, not a copy of the English", () => {
    for (const step of [...counterTour, ...ownerTour]) {
      const en = captionFor("en", step.caption).line;
      expect(captionFor("hi", step.caption).line).toMatch(/[\u0900-\u097F]/);
      expect(captionFor("kn", step.caption).line).toMatch(/[\u0C80-\u0CFF]/);
      expect(en).toMatch(/^[\x20-\x7E]+$/);
    }
  });

  it("falls back to the reply language, auto -> en", () => {
    expect(tourLang(undefined, "hi")).toBe("hi");
    expect(tourLang(undefined, "kn")).toBe("kn");
    expect(tourLang(undefined, "en")).toBe("en");
    expect(tourLang(undefined, "auto")).toBe("en");
    expect(tourLang(undefined, undefined)).toBe("en");
    expect(tourLang(undefined, null)).toBe("en");
  });
});
