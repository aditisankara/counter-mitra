import { localizedName } from "../../counter/resolve";
import type { BaseUnit, Item, OwnerLanguage } from "../../db/types";
import { responseFor } from "../../lang";
import type { LastRestock, MonthTotal, Saved } from "./store";
import type { Missing, Note } from "./understand";

// What the assistant says back. Short sentences on purpose: each one can be played
// from the recordings that ship with the app (src/offline/voiceLines.ts).
//
// VERIFY: Hindi and Kannada with native speakers.

export type Lang = OwnerLanguage;
const none = { phrases: {} as never, ttsLocales: [] };
const num = (n: number) => String(Math.round(n * 100) / 100);

const UNIT: Record<Lang, Record<BaseUnit, string>> = {
  en: { kg: "kg", g: "grams", litre: "litres", piece: "pieces", bunch: "bunches" },
  hi: { kg: "किलो", g: "ग्राम", litre: "लीटर", piece: "पीस", bunch: "गड्डी" },
  kn: { kg: "ಕೆಜಿ", g: "ಗ್ರಾಂ", litre: "ಲೀಟರ್", piece: "ಪೀಸ್", bunch: "ಕಟ್ಟು" },
};
export const amount = (n: number, unit: BaseUnit, lang: Lang) =>
  `${num(n)} ${lang === "en" && n === 1 && unit !== "kg" ? { g: "gram", litre: "litre", piece: "piece", bunch: "bunch" }[unit] : UNIT[lang][unit]}`;

/** Fixed sentences, recorded for offline use. */
export const LINES: Record<Lang, Record<"noted" | "same" | "cameToday" | "cameYesterday" | "undone" | "askItem" | "askPrice" | "askStock" | "askWhich" | "confirm" | "cancelled" | "nothing" | "failed" | "noStock", string>> = {
  en: {
    noted: "Noted.", same: "That is already the price.", cameToday: "Stock noted for today.", cameYesterday: "Stock noted for yesterday.", undone: "Taken back.",
    askItem: "Which item?", askPrice: "What is the price?", askStock: "How much came in?", askWhich: "Which one?", confirm: "Shall I save this?",
    cancelled: "Nothing was changed.", nothing: "Nothing was heard. Hold and try again.", failed: "Voice is not working right now. You can type it instead.", noStock: "No stock has been noted yet.",
  },
  hi: {
    noted: "लिख लिया।", same: "यही दाम पहले से है।", cameToday: "आज का स्टॉक लिख लिया।", cameYesterday: "कल का स्टॉक लिख लिया।", undone: "वापस ले लिया।",
    askItem: "कौन सा सामान?", askPrice: "दाम कितना है?", askStock: "कितना आया?", askWhich: "कौन सा?", confirm: "क्या इसे सेव कर दूँ?",
    cancelled: "कुछ नहीं बदला।", nothing: "कुछ सुनाई नहीं दिया। दबाकर फिर बोलिए।", failed: "अभी आवाज़ काम नहीं कर रही। आप टाइप कर सकते हैं।", noStock: "अभी तक कोई स्टॉक नहीं लिखा गया।",
  },
  kn: {
    noted: "ಬರೆದುಕೊಂಡೆ.", same: "ಬೆಲೆ ಮೊದಲೇ ಅಷ್ಟೇ ಇದೆ.", cameToday: "ಇವತ್ತಿನ ಸ್ಟಾಕ್ ಬರೆದುಕೊಂಡೆ.", cameYesterday: "ನಿನ್ನೆಯ ಸ್ಟಾಕ್ ಬರೆದುಕೊಂಡೆ.", undone: "ವಾಪಸ್ ತೆಗೆದುಕೊಂಡೆ.",
    askItem: "ಯಾವ ಸಾಮಾನು?", askPrice: "ಬೆಲೆ ಎಷ್ಟು?", askStock: "ಎಷ್ಟು ಬಂತು?", askWhich: "ಯಾವುದು?", confirm: "ಇದನ್ನು ಸೇವ್ ಮಾಡಲೇ?",
    cancelled: "ಏನೂ ಬದಲಾಗಿಲ್ಲ.", nothing: "ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ. ಒತ್ತಿ ಹಿಡಿದು ಮತ್ತೆ ಹೇಳಿ.", failed: "ಈಗ ಧ್ವನಿ ಕೆಲಸ ಮಾಡುತ್ತಿಲ್ಲ. ನೀವು ಟೈಪ್ ಮಾಡಬಹುದು.", noStock: "ಇನ್ನೂ ಯಾವ ಸ್ಟಾಕ್ ಬರೆದಿಲ್ಲ.",
  },
};

/** "Sugar, 48 rupees per kg": the same sentence the counter says. */
export function priceLine(item: Item, price: number, lang: Lang): string {
  return responseFor(lang, none).phrases.perUnit.replace("{item}", localizedName(item, lang)).replace("{price}", num(price)).replace("{unit}", item.baseUnit);
}

/** "Sugar, 50 kg." */
export const stockLine = (item: Item, n: number, lang: Lang) => `${localizedName(item, lang)}, ${amount(n, item.baseUnit, lang)}`;

const ends = (s: string, lang: Lang) => (/[.।?!]$/.test(s) ? s : s + (lang === "hi" ? "।" : "."));

export function day(daysAgo: number, lang: Lang): string {
  if (daysAgo === 0) return { en: "today", hi: "आज", kn: "ಇವತ್ತು" }[lang];
  if (daysAgo === 1) return { en: "yesterday", hi: "कल", kn: "ನಿನ್ನೆ" }[lang];
  return { en: `${daysAgo} days ago`, hi: `${daysAgo} दिन पहले`, kn: `${daysAgo} ದಿನಗಳ ಹಿಂದೆ` }[lang];
}

export function savedText(saved: Saved[], lang: Lang): string {
  const l = LINES[lang], out: string[] = [];
  const nothingNew = saved.every((s) => s.stock === undefined && s.newPrice === s.oldPrice);
  out.push(nothingNew ? l.same : l.noted);
  for (const s of saved) {
    if (s.newPrice !== undefined) out.push(priceLine(s.item, s.newPrice, lang));
    if (s.stock !== undefined) {
      out.push(stockLine(s.item, s.stock, lang));
      out.push(s.daysAgo === 0 ? l.cameToday : s.daysAgo === 1 ? l.cameYesterday
        : { en: `Stock noted for ${day(s.daysAgo, "en")}.`, hi: `${day(s.daysAgo, "hi")} का स्टॉक लिख लिया।`, kn: `${day(s.daysAgo, "kn")} ಬಂದ ಸ್ಟಾಕ್ ಬರೆದುಕೊಂಡೆ.` }[lang]);
    }
  }
  return out.map((s) => ends(s, lang)).join(" ");
}

export function missingText(m: Missing, lang: Lang): string {
  const l = LINES[lang], name = m.items[0] && localizedName(m.items[0], lang);
  if (m.need === "item") {
    return m.unknown ? { en: `“${m.unknown}” is not on your list.`, hi: `“${m.unknown}” आपकी लिस्ट में नहीं है।`, kn: `“${m.unknown}” ನಿಮ್ಮ ಲಿಸ್ಟ್‌ನಲ್ಲಿ ಇಲ್ಲ.` }[lang] : l.askItem;
  }
  if (m.need === "which") return l.askWhich;
  if (m.need === "unit") {
    const u = UNIT[lang][m.items[0].baseUnit];
    return { en: `${name} is sold by ${u}. Say it again with ${u}.`, hi: `${name} ${u} में बिकता है। ${u} के साथ फिर बोलिए।`, kn: `${name} ${u} ಲೆಕ್ಕದಲ್ಲಿ ಇದೆ. ${u} ಸೇರಿಸಿ ಮತ್ತೆ ಹೇಳಿ.` }[lang];
  }
  return `${name}. ${m.need === "price" ? l.askPrice : l.askStock}`;
}

const WHY: Record<Lang, Record<NonNullable<Note["check"]>, string>> = {
  en: { "far-from-old-price": "This is far from the old price.", "item-guess": "I am not sure I heard the item right.", "stock-or-not": "Is this stock that came in?", "two-prices": "I heard two prices." },
  hi: { "far-from-old-price": "यह पुराने दाम से बहुत अलग है।", "item-guess": "सामान का नाम ठीक से समझ नहीं आया।", "stock-or-not": "क्या यह नया स्टॉक है?", "two-prices": "दो दाम सुनाई दिए।" },
  kn: { "far-from-old-price": "ಇದು ಹಳೆ ಬೆಲೆಗಿಂತ ತುಂಬಾ ಬೇರೆ ಇದೆ.", "item-guess": "ಸಾಮಾನಿನ ಹೆಸರು ಸರಿಯಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ.", "stock-or-not": "ಇದು ಹೊಸ ಸ್ಟಾಕಾ?", "two-prices": "ಎರಡು ಬೆಲೆ ಕೇಳಿಸಿತು." },
};
export const whyText = (check: NonNullable<Note["check"]>, lang: Lang) => WHY[lang][check];
export function confirmText(notes: Note[], lang: Lang): string {
  const out: string[] = [];
  const why = notes.find((n) => n.check)?.check;
  if (why) out.push(whyText(why, lang));
  for (const n of notes) {
    if (n.price !== undefined) out.push(priceLine(n.item, n.price, lang));
    if (n.stock !== undefined) out.push(stockLine(n.item, n.stock, lang));
  }
  out.push(LINES[lang].confirm);
  return out.map((s) => ends(s, lang)).join(" ");
}

const date = (at: number, lang: Lang) => new Date(at).toLocaleDateString(`${lang}-IN`, { day: "numeric", month: "long" });
const daysSince = (at: number, now: number) => Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
const when = (at: number, now: number, lang: Lang) => (daysSince(at, now) <= 1 ? day(Math.max(0, daysSince(at, now)), lang) : `${date(at, lang)} (${day(daysSince(at, now), lang)})`);

export function lastText(item: Item, last: LastRestock | null, now: number, lang: Lang): string {
  const name = localizedName(item, lang);
  if (!last) return { en: `No stock has been noted for ${name} yet.`, hi: `${name} का कोई स्टॉक अभी तक नहीं लिखा गया।`, kn: `${name} ಸ್ಟಾಕ್ ಇನ್ನೂ ಬರೆದಿಲ್ಲ.` }[lang];
  const w = when(last.at, now, lang);
  if (last.quantity === null) {
    return {
      en: `${name}: probably ${w}. You changed its price then, but did not note any stock.`,
      hi: `${name}: शायद ${w}। तब आपने दाम बदला था, पर स्टॉक नहीं लिखवाया।`,
      kn: `${name}: ಬಹುಶಃ ${w}. ಆಗ ಬೆಲೆ ಬದಲಾಯಿಸಿದ್ದೀರಿ, ಆದರೆ ಸ್ಟಾಕ್ ಬರೆಸಿಲ್ಲ.`,
    }[lang];
  }
  const a = amount(last.quantity, item.baseUnit, lang);
  return { en: `${name}: ${a} came in ${w}.`, hi: `${name}: ${a}, ${w} आया था।`, kn: `${name}: ${a}, ${w} ಬಂದಿತ್ತು.` }[lang];
}

export function totalText(item: Item, total: MonthTotal | undefined, month: "this" | "last", lang: Lang): string {
  const name = localizedName(item, lang), a = (n: number) => amount(n, item.baseUnit, lang);
  const now = total?.thisMonth ?? 0, before = total?.lastMonth ?? 0;
  if (month === "last") return { en: `${name}: ${a(before)} came in last month.`, hi: `${name}: पिछले महीने ${a(before)} आया।`, kn: `${name}: ಕಳೆದ ತಿಂಗಳು ${a(before)} ಬಂತು.` }[lang];
  return { en: `${name}: ${a(now)} this month so far, ${a(before)} last month.`, hi: `${name}: इस महीने अब तक ${a(now)}, पिछले महीने ${a(before)}।`, kn: `${name}: ಈ ತಿಂಗಳು ಇಲ್ಲಿಯವರೆಗೆ ${a(now)}, ಕಳೆದ ತಿಂಗಳು ${a(before)}.` }[lang];
}

/** Reply in the language of the words on screen, else the owner's own. */
export const languageOf = (said: string, usual: Lang): Lang => (/[ಀ-೿]/.test(said) ? "kn" : /[ऀ-ॿ]/.test(said) ? "hi" : usual);
