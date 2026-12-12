import type { CaptionKey } from "./captions";

// A tour is an ordered list of steps. Each points at a target element (by its
// `data-tour` attribute) or is centred on the screen. The overlay reads the
// target's getBoundingClientRect() to cut the spotlight — no external dep.

export interface TourStep {
  id: string;
  /** `data-tour="..."` value of the element to spotlight. null = centred caption, full scrim. */
  target: string | null;
  caption: CaptionKey;
  /** The opening card: big language buttons instead of Next. Never spoken. */
  pickLanguage?: boolean;
  /** The live "try it" step: the user interacts with the real control underneath. */
  live?: boolean;
  /** Auto-advance when the counter reaches its "answered" phase (the money moment). */
  advanceOnAnswered?: boolean;
}

// TOUR A — Counter (shop helper). Auto, once, on first launch after the list is
// seeded. Skippable; replayable from the footer. Step 3 is a real voice attempt.
export const counterTour: TourStep[] = [
  { id: "language", target: null, caption: "language", pickLanguage: true },
  { id: "welcome", target: null, caption: "welcome" },
  { id: "try", target: "hold", caption: "tryIt", live: true, advanceOnAnswered: true },
  { id: "price", target: "price", caption: "price" },
  { id: "tapgrid", target: "tapgrid", caption: "tapGrid" },
  { id: "owner", target: "owner", caption: "owner" },
  { id: "done", target: null, caption: "done" },
];

// TOUR B — Owner. Auto, once, on first unlock. Narrated only: no live step.
// Uses the language picked in the counter tour; it can be switched on any card.
export const ownerTour: TourStep[] = [
  { id: "owner-welcome", target: "assistant", caption: "ownerWelcome" },
  { id: "owner-prices", target: "prices", caption: "ownerPrices" },
  { id: "owner-alerts", target: "alerts", caption: "ownerAlerts" },
  { id: "owner-settings", target: "settings", caption: "ownerSettings" },
  { id: "owner-done", target: null, caption: "ownerDone" },
];
