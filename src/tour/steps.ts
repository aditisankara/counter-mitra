import type { CaptionKey } from "./captions";

// A tour is an ordered list of steps. Each points at a target element (by its
// `data-tour` attribute) or is centred on the screen. The overlay reads the
// target's getBoundingClientRect() to cut the spotlight — no external dep.

export type TourIcon = "mic" | "hand" | "rupee" | "grid" | "lock" | "check";

export interface TourStep {
  id: string;
  /** `data-tour="..."` value of the element to spotlight. null = centred caption, full scrim. */
  target: string | null;
  caption: CaptionKey;
  icon: TourIcon;
  /** The live "try it" step: the user interacts with the real control underneath. */
  live?: boolean;
  /** Auto-advance when the counter reaches its "answered" phase (the money moment). */
  advanceOnAnswered?: boolean;
}

// TOUR A — Counter (shop helper). Auto, once, on first launch after the list is
// seeded. Skippable; replayable from the footer. Step 3 is a real voice attempt.
export const counterTour: TourStep[] = [
  { id: "welcome", target: null, caption: "welcome", icon: "mic" },
  { id: "hold", target: "hold", caption: "holdExplain", icon: "hand" },
  { id: "try", target: "hold", caption: "tryIt", icon: "mic", live: true, advanceOnAnswered: true },
  { id: "price", target: "price", caption: "price", icon: "rupee" },
  { id: "tapgrid", target: "tapgrid", caption: "tapGrid", icon: "grid" },
  { id: "owner", target: "owner", caption: "owner", icon: "lock" },
  { id: "done", target: null, caption: "done", icon: "check" },
];

// TOUR B — Owner. Narrated-only (no live step until the owner mic is fixed), and
// targeted at the 3-pillar redesign (Prices / Alerts / Settings) which is not
// built yet. Defined here so the engine is ready; wire it into the owner screen
// once that redesign lands (give the pillars data-tour="prices|alerts|settings").
export const ownerTour: TourStep[] = [
  { id: "owner-welcome", target: null, caption: "ownerWelcome", icon: "lock" },
  { id: "owner-prices", target: "prices", caption: "ownerPrices", icon: "rupee" },
  { id: "owner-alerts", target: "alerts", caption: "ownerAlerts", icon: "rupee" },
  { id: "owner-settings", target: "settings", caption: "ownerSettings", icon: "lock" },
  { id: "owner-done", target: null, caption: "ownerDone", icon: "check" },
];
