// Price maths. Prices ALWAYS come from an item's stored pricePerUnit — never the
// parser, never guessed. Rounded to the nearest rupee for speech + display.

export function roundRupees(n: number): number {
  return Math.round(n);
}

/**
 * Rupees for a lookup: pricePerUnit × quantity-in-base-units.
 * No quantity => the per-unit price.
 */
export function computeLookupRupees(
  pricePerUnit: number,
  quantityInBase: number | null,
): number {
  const q = quantityInBase ?? 1;
  return roundRupees(pricePerUnit * q);
}
