import type { Item } from "../../db/types";
import { itemsIn, shopWords } from "../notes/understand";
import { parseVoiceItemCreation } from "../voiceCreate";
import type { OwnerToolCall } from "./types";

const numberPattern = /(?:₹|rs\.?|rupees?|ರೂಪಾಯಿ|रुपये?)?\s*(\d+(?:\.\d+)?)/gi;
const unitPattern = /\b(kg|kilograms?|kilo|g|grams?|litres?|liters?|l|ml|pieces?|pcs?|dozen|bunch(?:es)?)\b|(?:ಕೆಜಿ|ಕಿಲೋ|ಗ್ರಾಂ|ಲೀಟರ್|ಮಿಲಿ|ಕಟ್ಟು|गड्डी|पीस|किलो|किलोग्राम|ग्राम|लीटर)/i;

function id(): string { return `local-${Date.now()}`; }
function call(name: OwnerToolCall["name"], args: Record<string, unknown>): OwnerToolCall {
  return { id: id(), name, arguments: args };
}

/** Writes are always selected by local rules; the LLM planner is read-only. */
export function isProtectedOwnerCall(value: OwnerToolCall | null | undefined): boolean {
  return Boolean(value?.name.startsWith("propose_"));
}

/** The item named, by whole words. Several or none: the text itself, so the caller can ask. */
function itemFrom(text: string, items: Item[]): string {
  const found = itemsIn(text, shopWords(items));
  return found.length === 1 ? found[0].name : text;
}

function priceParts(text: string): { quotedPrice?: number; quotedQuantity: number; quotedUnit: string } {
  const parsed = parseVoiceItemCreation(text);
  const unit = text.match(unitPattern)?.[0] ?? (parsed.ok ? parsed.draft.quotedUnit : "kg");
  const values = [...text.matchAll(numberPattern)].map((match) => Number(match[1])).filter(Number.isFinite);
  const quantityMatch = text.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${unitPattern.source})`, "i"));
  const priceMatch = text.match(/(?:₹|rs\.?|rupees?|ರೂಪಾಯಿ|रुपये?)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:rupees?|rs\.?|ರೂಪಾಯಿ|रुपये?)/i);
  const quotedQuantity = priceMatch && values.length <= 1 ? 1 : quantityMatch ? Number(quantityMatch[1]) : parsed.ok ? parsed.draft.quotedQuantity : 1;
  const quotedPrice = priceMatch ? Number(priceMatch[1] ?? priceMatch[2]) : parsed.ok ? parsed.draft.quotedPrice : [...values].reverse().find((value) => value !== quotedQuantity) ?? values[values.length - 1];
  return { quotedPrice, quotedQuantity, quotedUnit: unit };
}

function valueAfter(text: string, pattern: RegExp): string {
  return text.match(pattern)?.[1]?.trim().replace(/[.?!]+$/, "") ?? "";
}

/** Fast, auditable routing for common demo phrases. Ambiguous requests go to the LLM planner. */
export function routeOwnerRequest(text: string, items: Item[]): OwnerToolCall | null {
  const q = text.trim();
  if (!q) return null;
  const l = q.toLocaleLowerCase();
  const itemQuery = itemFrom(q, items);
  const hasKnownItem = itemQuery !== q;
  const mandi = /mandi|apmc|market|ಎಪಿಎಂಸಿ|ಮಂಡಿ|ಮಾರುಕಟ್ಟೆ|एपीएमसी|मंडी|बाज़ार|बाजार/.test(l);
  const trend = /trend|lately|history|change|ಪ್ರವೃತ್ತಿ|ಇತಿಹಾಸ|ಚಲನೆ|ಇತ್ತೀಚ|ಟ್ರೆಂಡ್|ट्रेंड|इतिहास|बदल/.test(l);
  const compare = /compare|cheapest|cheaper|which mandi|ಹೋಲಿಸ|ಅಗ್ಗ|सस्ता|तुलना/.test(l);
  const buy = /buy|restock|purchase|good time|ಖರೀದ|ಸ್ಟಾಕ್|खरीद|स्टॉक/.test(l);
  const catalogue = /what all can i find|what.*available|catalog(?:ue)?|list.*commod|ಏನೇನು|ಯಾವ.*(?:ಲಭ್ಯ|ಸಿಗ)|ಪಟ್ಟಿ|क्या.*(?:मिल|उपलब्ध)|सूची/.test(l);
  const updateWords = /(?:set|update|change|make).*(?:price|rate)|(?:price|rate).*(?:set|update|change|make)|(?:ಬೆಲೆ|ದರ|ರೇಟ್).*(?:ಮಾಡಿ|ಬದಲ|ಇಡಿ|ಹೊಂದಿಸಿ|ಆಗಲಿ)|(?:कीमत|भाव|रेट).*(?:कर|बदल|सेट|रख|हो)|(?:bele|dara|rate).*(?:maadi|badal|set)|(?:keemat|bhav|rate).*(?:karo|kar do|badal|set)/.test(l);
  const looksLikeQuestion = /\?|what|how much|ಎಷ್ಟು|ಯಾವ|क्या|कितना|कितनी/.test(l);
  const hasCurrencyAndUnit = /₹|rs\.?|rupees?|ರೂಪಾಯಿ|रुपये?/.test(l) && unitPattern.test(l);
  const update = updateWords || (hasKnownItem && hasCurrencyAndUnit && !looksLikeQuestion);
  const add = /(?:add|new item|create item)|ಸೇರಿಸಿ|ಹೊಸ ಐಟಂ|जोड़|नया आइटम/.test(l);
  const listShop = /(?:list|show|what.*in).*(?:inventory|catalog(?:ue)?|items)|ನನ್ನ.*(?:ಪಟ್ಟಿ|ವಸ್ತು)|सामान.*(?:दिख|सूची)/.test(l);
  const remove = /(?:delete|remove).*(?:item|product)?|ಅಳಿಸಿ|ತೆಗೆದುಹಾಕಿ|हटाओ|डिलीट/.test(l);
  const rename = /rename|change.*name|ಹೆಸರು.*ಬದಲ|नाम.*बदल/.test(l);
  const alias = /add.*alias|alias.*add|ಅಡ್ಡಹೆಸರು.*ಸೇರಿಸ|उपनाम.*जोड़/.test(l);
  const mandiSetup = mandi && /(?:set|configure|change).*(?:state|district)|ರಾಜ್ಯ.*(?:ಹೊಂದಿಸ|ಬದಲ)|राज्य.*(?:सेट|बदल)/.test(l);
  const dismissAlert = /(?:dismiss|clear|remove).*(?:alert|nudge)|(?:alert|nudge).*(?:dismiss|clear)|ಎಚ್ಚರಿಕೆ.*(?:ತೆಗೆ|ಅಳಿಸ)|अलर्ट.*(?:हटा|साफ)/.test(l);
  const listAlerts = /(?:show|list|what).*(?:alerts|nudges)|(?:alerts|nudges).*(?:show|list)|ಎಚ್ಚರಿಕೆ.*(?:ತೋರಿಸ|ಪಟ್ಟಿ)|अलर्ट.*(?:दिख|सूची)/.test(l);
  const priceQuestion = /price|rate|ಬೆಲೆ|ದರ|कीमत|भाव/.test(l);

  if (mandi && catalogue) return call("list_apmc_commodities", {});
  if (!mandi && listShop) return call("list_catalogue", {});
  if (dismissAlert) return call("propose_alert_dismiss", { itemQuery });
  if (listAlerts) return call("list_price_alerts", {});
  if (mandiSetup) return call("propose_mandi_setup", {
    state: valueAfter(q, /(?:state|ರಾಜ್ಯ|राज्य)\s*(?:to|as|ಗೆ|को)?\s*([\p{L} ]+?)(?=\s+(?:district|ಜಿಲ್ಲೆ|जिला)\b|$)/iu),
    district: valueAfter(q, /(?:district|ಜಿಲ್ಲೆ|जिला)\s*(?:to|as|ಗೆ|को)?\s*([\p{L} ]+)$/iu),
  });
  if (alias) return call("propose_alias_add", { itemQuery, alias: valueAfter(q, /(?:alias|ಅಡ್ಡಹೆಸರು|उपनाम)\s*(?:as|to|ಎಂದು|के रूप में)?\s*["“]?([^"”]+?)["”]?(?=\s+(?:to|for|ಗೆ|के लिए)\s|$)/iu) });
  if (rename) return call("propose_item_rename", { itemQuery: itemFrom(q.split(/\bto\b|नाम|ಹೆಸರು/i)[0], items), newName: valueAfter(q, /(?:rename.*?\s+to|name\s+to|ಹೆಸರು.*?ಎಂದು|नाम.*?बदलकर)\s*([\p{L}][\p{L} ]*)$/iu) });
  if (remove) return call("propose_item_delete", { itemQuery });
  if (add) {
    const parsed = parseVoiceItemCreation(q);
    if (parsed.ok) return call("propose_item_add", { name: parsed.draft.name, aliases: parsed.draft.aliases, ...priceParts(q) });
    return call("propose_item_add", { name: itemQuery, ...priceParts(q) });
  }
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
  if (priceQuestion || (hasKnownItem && looksLikeQuestion && (/₹|rs\.?|rupees?|ರೂಪಾಯಿ|रुपये?/.test(l) || unitPattern.test(l)))) return call("get_shop_price_at_date", { itemQuery, date: "today" });
  return null;
}
