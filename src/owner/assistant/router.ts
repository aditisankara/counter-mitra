import type { Item } from "../../db/types";
import type { OwnerToolCall } from "./types";

const numberPattern = /(?:₹|rs\.?|rupees?|ರೂಪಾಯಿ|रुपये?)?\s*(\d+(?:\.\d+)?)/gi;
const unitPattern = /\b(kg|kilograms?|kilo|g|grams?|litres?|liters?|l|ml|pieces?|pcs?|dozen)\b|(?:ಕೆಜಿ|ಕಿಲೋ|ಗ್ರಾಂ|ಲೀಟರ್|ಮಿಲಿ|पीस|किलो|किलोग्राम|ग्राम|लीटर)/i;

function id(): string { return `local-${Date.now()}`; }
function call(name: OwnerToolCall["name"], args: Record<string, unknown>): OwnerToolCall {
  return { id: id(), name, arguments: args };
}

function itemFrom(text: string, items: Item[]): string {
  const lower = text.toLocaleLowerCase();
  const found = items
    .flatMap((item) => [item.name, ...item.aliases].map((term) => ({ item: item.name, term })))
    .sort((a, b) => b.term.length - a.term.length)
    .find(({ term }) => lower.includes(term.toLocaleLowerCase()));
  return found?.item ?? text;
}

function priceParts(text: string): { quotedPrice?: number; quotedQuantity: number; quotedUnit: string } {
  const unit = text.match(unitPattern)?.[0] ?? "kg";
  const values = [...text.matchAll(numberPattern)].map((match) => Number(match[1])).filter(Number.isFinite);
  return { quotedPrice: values.length ? values[values.length - 1] : undefined, quotedQuantity: values.length > 1 ? values[0] : 1, quotedUnit: unit };
}

/** Fast, auditable routing for common demo phrases. Ambiguous requests go to the LLM planner. */
export function routeOwnerRequest(text: string, items: Item[]): OwnerToolCall | null {
  const q = text.trim();
  if (!q) return null;
  const l = q.toLocaleLowerCase();
  const itemQuery = itemFrom(q, items);
  const mandi = /mandi|apmc|market|ಎಪಿಎಂಸಿ|ಮಂಡಿ|ಮಾರುಕಟ್ಟೆ|एपीएमसी|मंडी|बाज़ार|बाजार/.test(l);
  const trend = /trend|lately|history|change|ಪ್ರವೃತ್ತಿ|ಇತಿಹಾಸ|ಚಲನೆ|ಇತ್ತೀಚ|ಟ್ರೆಂಡ್|ट्रेंड|इतिहास|बदल/.test(l);
  const compare = /compare|cheapest|cheaper|which mandi|ಹೋಲಿಸ|ಅಗ್ಗ|सस्ता|तुलना/.test(l);
  const buy = /buy|restock|purchase|good time|ಖರೀದ|ಸ್ಟಾಕ್|खरीद|स्टॉक/.test(l);
  const catalogue = /what all can i find|what.*available|catalog(?:ue)?|list.*commod|ಏನೇನು|ಯಾವ.*(?:ಲಭ್ಯ|ಸಿಗ)|ಪಟ್ಟಿ|क्या.*(?:मिल|उपलब्ध)|सूची/.test(l);
  const update = /(?:set|update|change|now|make).*(?:price|rate)|(?:price|rate).*(?:set|update|change)|ಬೆಲೆ.*(?:ಮಾಡಿ|ಬದಲ)|कीमत.*(?:कर|बदल)/.test(l);
  const add = /(?:add|new item|create item)|ಸೇರಿಸಿ|ಹೊಸ ಐಟಂ|जोड़|नया आइटम/.test(l);

  if (mandi && catalogue) return call("list_apmc_commodities", {});
  if (add) return call("propose_item_add", { name: itemQuery, ...priceParts(q) });
  if (update) return call("propose_price_update", { itemQuery, ...priceParts(q) });
  if (mandi && compare) return call("compare_mandi_prices", { itemQuery });
  if ((mandi && trend) || /apmc.*trend/.test(l)) return call("analyze_mandi_price_history", { itemQuery, periodDays: 30 });
  if (buy) return call("assess_buying_price", { itemQuery });
  if (mandi) return call("get_latest_mandi_price", { itemQuery });
  if (/yesterday|today|ನಿನ್ನೆ|ಇಂದು|कल|आज|\d{4}-\d{2}-\d{2}/.test(l)) {
    const date = /yesterday|ನಿನ್ನೆ|कल/.test(l) ? "yesterday" : /today|ಇಂದು|आज/.test(l) ? "today" : l.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "today";
    return call("get_shop_price_at_date", { itemQuery, date });
  }
  if (trend) return call("analyze_shop_price_history", { itemQuery, periodDays: 30 });
  return null;
}
