import { CLOSE, SURE, type Heard } from "./model";

/** Up to this gap it is offered as a question, without a price. */
const POSSIBLE = 14;

export interface Decision {
  text: string;
  /** Set when a person should confirm: what they may have said. */
  maybe?: string[];
}

/**
 * Choose between what was heard freely and the shop's own words.
 * `itemOf` names what a sentence would be answered with, or null if nothing.
 */
export function decide(heard: Heard, itemOf: (text: string) => string | null): Decision {
  const [best] = heard.fitted;
  if (!best) return { text: heard.free };
  const item = itemOf(best.text);
  const rivals = heard.fitted.filter((f) => f.gap - best.gap <= CLOSE).map((f) => ({ ...f, item: itemOf(f.text) }));
  const tied = best.gap <= POSSIBLE && rivals.some((r) => r.item && r.item !== item);
  if (item && !tied && (best.gap <= SURE || itemOf(heard.free) === item)) return { text: best.text };
  // A word the shop does not list: let the usual matching say so.
  if (!item && best.gap <= SURE) return { text: best.text };
  if (!item || best.gap > POSSIBLE) return { text: heard.free };
  const seen = new Set<string>();
  return { text: best.text, maybe: rivals.filter((r) => r.item && !seen.has(r.item) && seen.add(r.item)).map((r) => r.text) };
}

/**
 * For the owner, whose words change the shop's prices: always asked first. What was
 * heard freely wins when it makes sense, since the fitted sentence may have dropped
 * the half it did not know.
 */
export function decideForOwner(heard: Heard, meaningOf: (text: string) => string | null): Decision {
  if (meaningOf(heard.free)) return { text: heard.free, maybe: [heard.free] };
  const best = heard.fitted.find((f) => f.gap <= POSSIBLE && meaningOf(f.text));
  return best ? { text: best.text, maybe: [best.text] } : { text: heard.free };
}
