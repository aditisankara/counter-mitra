import type { Item } from "../db/types";

const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase().trim();

/**
 * Items whose name or any alias matches the query, best first: whole word ("dal"
 * in "Toor dal"), then start of a word ("dal" in "dalchini"). Matches inside a
 * word are used only when nothing better exists. Aliases carry the Hindi, Kannada
 * and romanised spellings, so any of them works.
 */
export function searchItems(items: Item[], query: string): Item[] {
  const q = fold(query);
  if (!q) return items;
  const rank = (term: string) =>
    ` ${term} `.includes(` ${q} `) ? 0 : ` ${term}`.includes(` ${q}`) ? 1 : term.includes(q) ? 2 : 3;
  const ranked = items.map((item) => ({ item, r: Math.min(...[item.name, ...item.aliases].map((t) => rank(fold(t)))) }));
  const at = (r: number) => ranked.filter((x) => x.r === r).map((x) => x.item);
  const best = [...at(0), ...at(1)];
  return best.length > 0 ? best : at(2);
}

/** First alias written in a non-Latin script, shown under the English name. */
export function localName(item: Item): string | null {
  const alias = item.aliases.find((a) => /[^\u0000-ɏ]/.test(a));
  return alias && alias !== item.name ? alias : null;
}

/** "₹45", "₹37.5" — never rounds away paise the owner set. */
export function rupees(value: number): string {
  return Number.isFinite(value)
    ? `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
    : "Price unavailable";
}
