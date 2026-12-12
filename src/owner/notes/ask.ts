// Questions about stock: "when did I last restock sugar?", "how much onion did I buy
// this month?". Answers come only from what the owner noted.

import type { Item } from "../../db/types";
import { itemsIn, type ShopWords } from "./understand";

export interface StockQuestion { kind: "last" | "total"; items: Item[]; month: "this" | "last" }

const WHEN = /\b(when|last|latest|previous|recent(ly)?)\b|कब|आखिर|आख़िर|पिछली|पिछला|\b(kab|aakhri|akhri|pichl\w+|yavaga|yaavaga|kone\w*)\b|ಯಾವಾಗ|ಕೊನೆ|ಹಿಂದಿನ/i;
const HOW_MUCH = /\bhow (much|many)\b|\btotal\b|कितन|कुल|\bkitn\w+|ಎಷ್ಟ|ಒಟ್ಟು|\b(eshtu|yeshtu)\b/i;
const LAST_MONTH = /last month|previous month|पिछले महीने|pichle (mahine|maheene)|ಕಳೆದ ತಿಂಗಳು|ಹೋದ ತಿಂಗಳು|kaleda tingalu/i;
const STOCK_WORDS = /re-?stock|\bstock(ed)?\b|\b(bought|buy|bring|brought|purchase\w*|came|come)\b|स्टॉक|स्टाक|मंगा|मंगवा|मँगा|खरीद|ख़रीद|लाया|लाए|आया|आई|माल|\b(manga\w+|kharid\w+|laya|aaya|bantu|tand\w+)\b|ಸ್ಟಾಕ್|ಬಂತು|ಬಂದ|ತಂದ|ತಗೊಂಡ|ಖರೀದಿ|ತರಿಸ/i;
/** Advice and market questions belong to the rest of the assistant. */
const ADVICE = /\b(should|good time|mandi|apmc|market)\b|मंडी|चाहिए|ಮಂಡಿ|ಮಾರುಕಟ್ಟೆ|ಎಪಿಎಂಸಿ/i;

export function stockQuestion(raw: string, shop: ShopWords): StockQuestion | null {
  if (!STOCK_WORDS.test(raw) || ADVICE.test(raw)) return null;
  const when = WHEN.test(raw) && !LAST_MONTH.test(raw), much = HOW_MUCH.test(raw);
  if (!when && !much) return null;
  return { kind: much ? "total" : "last", items: itemsIn(raw, shop), month: LAST_MONTH.test(raw) ? "last" : "this" };
}
