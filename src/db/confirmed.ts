import type { Item, PriceChange } from "./types";

/**
 * Was this price set by the owner, or is it still the estimate the app shipped
 * with? Used once, when a phone already in use upgrades, and for old backups
 * that do not say. In doubt it counts as the owner's: a real price must never
 * lose its standing.
 *
 * Still an estimate only when the owner never touched it: every history entry
 * for it came from the starter list, and the price is the one that list gave.
 * With no history at all, it is compared with the starter list by name.
 */
export function isOwnerPrice(
  item: Pick<Item, "id" | "name" | "pricePerUnit">,
  history: PriceChange[],
  estimateFor: (name: string) => number | undefined,
): boolean {
  const mine = history.filter((h) => h.itemId === item.id);
  if (mine.some((h) => h.source !== "seed")) return true;
  const seeded = [...mine].sort((a, b) => a.changedAt - b.changedAt);
  const lastSeed = seeded[seeded.length - 1];
  const estimate = lastSeed ? lastSeed.newPrice : estimateFor(item.name);
  return estimate === undefined || estimate !== item.pricePerUnit;
}

/** False only for a price the owner has not yet set or accepted. */
export function unconfirmed(item: Pick<Item, "confirmed"> | null | undefined): boolean {
  return item?.confirmed === false;
}
