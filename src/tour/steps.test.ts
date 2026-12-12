import { describe, expect, it } from "vitest";
import { counterTour, ownerTour } from "./steps";
import { captionFor, TOUR_LANGS, tourLang } from "./captions";

describe("counter tour registry", () => {
  it("follows the brief: 7 steps, one live try-it that auto-advances", () => {
    expect(counterTour).toHaveLength(7);
    const live = counterTour.filter((s) => s.live);
    expect(live).toHaveLength(1);
    expect(live[0].advanceOnAnswered).toBe(true);
    // The live step and the explain step both spotlight the hold button.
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

  it("maps reply-language settings to a tour language, auto -> en", () => {
    expect(tourLang("hi")).toBe("hi");
    expect(tourLang("kn")).toBe("kn");
    expect(tourLang("en")).toBe("en");
    expect(tourLang("auto")).toBe("en");
    expect(tourLang(undefined)).toBe("en");
    expect(tourLang(null)).toBe("en");
  });
});
