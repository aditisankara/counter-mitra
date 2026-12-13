import type { OwnerLanguage } from "../../db/types";
import type { OwnerToolCall, OwnerToolResult, PendingOwnerMutation } from "./types";

function finite(value: unknown): number | null {
  if (value == null || value === "" || typeof value === "boolean") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// Never put NaN/Infinity in owner-facing text. A missing value is shown honestly
// as unavailable; tool-specific guards below give a clearer fallback where the
// number is essential to the answer.
const money = (value: unknown) => {
  const parsed = finite(value);
  return parsed == null ? "price unavailable" : `₹${parsed.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
};
const n = (value: unknown) => {
  const parsed = finite(value);
  return parsed == null ? "unavailable" : parsed.toLocaleString("en-IN", { maximumFractionDigits: 2 });
};

function incompleteHistory(language: OwnerLanguage): string {
  if (language === "hi") return "पुराने भाव के कुछ रिकॉर्ड अधूरे हैं, इसलिए मैं सुरक्षित रूप से रुझान नहीं बता सकता।";
  if (language === "kn") return "ಹಳೆಯ ಬೆಲೆಯ ಕೆಲವು ದಾಖಲೆಗಳು ಅಪೂರ್ಣವಾಗಿವೆ, ಆದ್ದರಿಂದ ಸುರಕ್ಷಿತವಾಗಿ ಪ್ರವೃತ್ತಿಯನ್ನು ಹೇಳಲು ಸಾಧ್ಯವಿಲ್ಲ.";
  return "Some historical price records are incomplete, so I cannot calculate a reliable trend yet.";
}

export function proposalText(p: PendingOwnerMutation, language: OwnerLanguage): string {
  const core = p.kind === "price-update" ? `${p.itemName}: ${money(p.oldPrice)} to ${money(p.newPrice)} per ${p.baseUnit}`
    : p.kind === "item-add" ? `${p.name}: ${money(p.pricePerUnit)} per ${p.baseUnit}`
    : p.kind === "item-rename" ? `Rename ${p.oldName} to ${p.newName}`
    : p.kind === "alias-add" ? `Add “${p.alias}” as an alias for ${p.itemName}`
    : p.kind === "item-delete" ? `Delete ${p.itemName} from the catalogue`
    : p.kind === "mandi-setup" ? `Set APMC area to ${p.state}${p.district ? `, ${p.district}` : ""}`
    : `Dismiss the price alert for ${p.itemName}`;
  if (language === "hi") return `${core}। क्या मैं इसे सेव कर दूँ?`;
  if (language === "kn") return `${core}. ಇದನ್ನು ಸೇವ್ ಮಾಡಲೇ?`;
  return `${core}. Shall I save this change?`;
}

function localizedError(message: string, language: OwnerLanguage): string {
  if (language === "hi") {
    if (/Set your state/.test(message)) return "लाइव APMC भाव देखने के लिए Prices to review → Mandi settings में अपना राज्य दर्ज करें।";
    if (/not available in the verified APMC/.test(message)) return "यह वस्तु अभी सत्यापित APMC सूची में उपलब्ध नहीं है।";
    if (/not enough|enough history|enough APMC/i.test(message)) return "इस वस्तु के लिए अभी पर्याप्त पुराना डेटा उपलब्ध नहीं है।";
    if (/Which item/.test(message)) return "कृपया बताइए कि आपका मतलब कौन-सी वस्तु या किस किस्म से है।";
    return `उपलब्ध डेटा से इसका उत्तर नहीं मिल सका। ${message}`;
  }
  if (language === "kn") {
    if (/Set your state/.test(message)) return "ಲೈವ್ APMC ಬೆಲೆಗಾಗಿ Prices to review → Mandi settingsನಲ್ಲಿ ನಿಮ್ಮ ರಾಜ್ಯವನ್ನು ನಮೂದಿಸಿ.";
    if (/not available in the verified APMC/.test(message)) return "ಈ ವಸ್ತು ಈಗ ಪರಿಶೀಲಿತ APMC ಪಟ್ಟಿಯಲ್ಲಿ ಲಭ್ಯವಿಲ್ಲ.";
    if (/not enough|enough history|enough APMC/i.test(message)) return "ಈ ವಸ್ತುವಿಗೆ ಇನ್ನೂ ಸಾಕಷ್ಟು ಹಳೆಯ ಬೆಲೆ ಮಾಹಿತಿ ಇಲ್ಲ.";
    if (/Which item/.test(message)) return "ನೀವು ಯಾವ ವಸ್ತು ಅಥವಾ ಯಾವ ತಳಿಯನ್ನು ಉದ್ದೇಶಿಸಿದ್ದೀರಿ ಎಂದು ತಿಳಿಸಿ.";
    return `ಲಭ್ಯವಿರುವ ಡೇಟಾದಿಂದ ಉತ್ತರ ಸಿಗಲಿಲ್ಲ. ${message}`;
  }
  return message;
}

export function fallbackAnswer(call: OwnerToolCall, result: OwnerToolResult, language: OwnerLanguage = "en"): string {
  if (!result.ok) return localizedError(result.error ?? "I could not answer that from the available data.", language);
  const d = result.data;
  if (call.name === "list_catalogue") {
    const rows = d.catalogue as { name: string; pricePerUnit: number; baseUnit: string }[];
    const summary = rows.slice(0, 12).map((item) => `${item.name} ${money(item.pricePerUnit)}/${item.baseUnit}`).join(", ");
    const more = rows.length > 12 ? `, plus ${rows.length - 12} more` : "";
    if (language === "hi") return `आपकी सूची में ${d.count} वस्तुएँ हैं: ${summary}${more}।`;
    if (language === "kn") return `ನಿಮ್ಮ ಪಟ್ಟಿಯಲ್ಲಿ ${d.count} ವಸ್ತುಗಳಿವೆ: ${summary}${more}.`;
    return `Your catalogue has ${d.count} items: ${summary}${more}.`;
  }
  if (call.name === "list_price_alerts") {
    const alerts = d.alerts as { itemName: string; pctUp: number }[];
    if (!alerts.length) return language === "kn" ? "ಈಗ ಯಾವುದೇ ಬೆಲೆ ಎಚ್ಚರಿಕೆಗಳಿಲ್ಲ." : language === "hi" ? "अभी कोई भाव अलर्ट नहीं है।" : "There are no price alerts right now.";
    const summary = alerts.map((alert) => `${alert.itemName} ${n(alert.pctUp)}%`).join(", ");
    if (language === "kn") return `${d.count} ಬೆಲೆ ಎಚ್ಚರಿಕೆಗಳಿವೆ: ${summary}.`;
    if (language === "hi") return `${d.count} भाव अलर्ट हैं: ${summary}।`;
    return `${d.count} price alerts need review: ${summary}.`;
  }
  if (call.name === "list_apmc_commodities") {
    const names = (d.catalogueItems as string[]).join(", ");
    if (language === "hi") return `APMC में अभी ये ${d.count} श्रेणियाँ मैप की गई हैं: ${names}। आज की उपलब्धता राज्य और तारीख पर निर्भर करती है।`;
    if (language === "kn") return `APMCಗೆ ಈಗ ${d.count} ಸರಕು ವರ್ಗಗಳನ್ನು ಮ್ಯಾಪ್ ಮಾಡಲಾಗಿದೆ: ${names}. ಇಂದಿನ ಲಭ್ಯತೆ ರಾಜ್ಯ ಮತ್ತು ದಿನಾಂಕದ ಮೇಲೆ ಅವಲಂಬಿತವಾಗಿದೆ.`;
    return `${d.count} APMC commodity categories are mapped: ${names}. Today's availability depends on the state and date.`;
  }
  switch (call.name) {
    case "get_shop_price_at_date":
      if (language === "hi") return `${d.item} का ${d.date} को सूचीबद्ध दुकान भाव ${money(d.price)} प्रति ${d.unit} था।`;
      if (language === "kn") return `${d.item}ನ ${d.date}ರ ಅಂಗಡಿ ಪಟ್ಟಿ ಬೆಲೆ ಪ್ರತಿ ${d.unit}ಗೆ ${money(d.price)} ಆಗಿತ್ತು.`;
      return `${d.item}'s listed shop price on ${d.date} was ${money(d.price)} per ${d.unit}.`;
    case "analyze_shop_price_history":
    case "analyze_mandi_price_history": {
      const s = d.stats as Record<string, unknown>;
      const essential = [s.first, s.latest, s.percentChange, s.min, s.max, s.median, s.observations];
      if (essential.some((value) => finite(value) == null)) return incompleteHistory(language);
      const direction = s.direction === "up" ? "rose" : s.direction === "down" ? "fell" : "was broadly flat";
      const quality = String(s.quality ?? "limited");
      if (language === "hi") return `${d.periodDays} दिनों में ${d.item} का भाव ${money(s.first)} से ${money(s.latest)} प्रति ${d.unit} हुआ—${n(s.percentChange)}% बदलाव। मध्य भाव ${money(s.median)} और दायरा ${money(s.min)}–${money(s.max)} था। यह ${s.observations} तारीख वाले रिकॉर्ड पर आधारित ${quality === "strong" ? "मजबूत" : quality === "moderate" ? "मध्यम" : "सीमित"} संकेत है।`;
      if (language === "kn") return `${d.periodDays} ದಿನಗಳಲ್ಲಿ ${d.item} ಬೆಲೆ ಪ್ರತಿ ${d.unit}ಗೆ ${money(s.first)}ರಿಂದ ${money(s.latest)}ಕ್ಕೆ ಬದಲಾಗಿದೆ—${n(s.percentChange)}% ಬದಲಾವಣೆ. ಮಧ್ಯಮ ಬೆಲೆ ${money(s.median)}, ವ್ಯಾಪ್ತಿ ${money(s.min)}–${money(s.max)}. ಇದು ${s.observations} ದಿನಾಂಕದ ದಾಖಲೆಗಳ ಆಧಾರದ ${quality === "strong" ? "ಬಲವಾದ" : quality === "moderate" ? "ಮಧ್ಯಮ" : "ಸೀಮಿತ"} ಸೂಚನೆ.`;
      return `Over ${d.periodDays} days, ${d.item} ${direction} from ${money(s.first)} to ${money(s.latest)} per ${d.unit} (${n(s.percentChange)}%). The median was ${money(s.median)}, with a ${money(s.min)}–${money(s.max)} range. This is a ${quality} signal based on ${s.observations} dated observations.`;
    }
    case "get_latest_mandi_price":
      if (language === "hi") return `${d.item} का नवीनतम तारीख वाला APMC क्षेत्रीय औसत थोक मॉडल भाव ${money(d.modalPerQuintal)} प्रति क्विंटल है, तारीख ${result.sourceDate ?? "उपलब्ध नहीं"}। यह मूल APMC इकाई है; इसे छोटी मात्रा में नहीं बदला गया है।`;
      if (language === "kn") return `${d.item}ನ ಇತ್ತೀಚಿನ ದಿನಾಂಕದ APMC ಪ್ರದೇಶ ಸರಾಸರಿ ಸಗಟು ಮಾದರಿ ಬೆಲೆ ಪ್ರತಿ ಕ್ವಿಂಟಾಲ್‌ಗೆ ${money(d.modalPerQuintal)}, ದಿನಾಂಕ ${result.sourceDate ?? "ಲಭ್ಯವಿಲ್ಲ"}. ಇದು ಮೂಲ APMC ಘಟಕ; ಸಣ್ಣ ಪ್ರಮಾಣಕ್ಕೆ ಪರಿವರ್ತಿಸಿಲ್ಲ.`;
      return `The latest-date APMC area-average wholesale modal price for ${d.item} is ${money(d.modalPerQuintal)} per quintal, dated ${result.sourceDate ?? "unknown"}. This is the original APMC unit and has not been converted to a smaller quantity.`;
    case "compare_mandi_prices": {
      const c = d.cheapest as Record<string, unknown>;
      if (language === "hi") return `हर मंडी की नवीनतम उपलब्ध रिपोर्ट की तुलना में ${c.market}, ${c.district} का APMC थोक भाव सबसे कम है: ${money(c.modalPerQuintal)} प्रति क्विंटल, तारीख ${c.date ?? result.sourceDate ?? "उपलब्ध नहीं"}। एक ही दिन की किस्मों का औसत लिया गया है; इकाई बदली नहीं गई है।`;
      if (language === "kn") return `ಪ್ರತಿ ಮಾರುಕಟ್ಟೆಯ ಇತ್ತೀಚಿನ ಲಭ್ಯ ವರದಿಗಳ ಹೋಲಿಕೆಯಲ್ಲಿ ${c.market}, ${c.district}ನ APMC ಸಗಟು ಬೆಲೆ ಅತಿ ಕಡಿಮೆ: ಪ್ರತಿ ಕ್ವಿಂಟಾಲ್‌ಗೆ ${money(c.modalPerQuintal)}, ದಿನಾಂಕ ${c.date ?? result.sourceDate ?? "ಲಭ್ಯವಿಲ್ಲ"}. ಒಂದೇ ದಿನದ ತಳಿಗಳನ್ನು ಸರಾಸರಿ ಮಾಡಲಾಗಿದೆ; ಘಟಕ ಬದಲಾಯಿಸಿಲ್ಲ.`;
      return `Among each market's latest available report, ${c.market}, ${c.district} is lowest at ${money(c.modalPerQuintal)} per quintal, dated ${c.date ?? result.sourceDate ?? "unknown"}. Same-day varieties are averaged and the unit is not converted.`;
    }
    case "assess_buying_price":
      if (language === "hi") return `मौजूदा थोक भाव ${money(d.current)} प्रति क्विंटल है, हाल के मध्य भाव से ${n(d.currentVsMedianPct)}% अंतर। संकेत: ${d.verdict}। यह केवल सलाह है।`;
      if (language === "kn") return `ಈಗಿನ ಸಗಟು ಬೆಲೆ ಪ್ರತಿ ಕ್ವಿಂಟಾಲ್‌ಗೆ ${money(d.current)}, ಇತ್ತೀಚಿನ ಮಧ್ಯಮ ಬೆಲೆಯಿಂದ ${n(d.currentVsMedianPct)}% ವ್ಯತ್ಯಾಸ. ಸೂಚನೆ: ${d.verdict}. ಇದು ಸಲಹೆ ಮಾತ್ರ.`;
      return `The current wholesale price is ${money(d.current)} per quintal, ${n(d.currentVsMedianPct)}% versus the recent median. Signal: ${d.verdict}. This is an advisory, not an automatic purchase decision.`;
    default:
      if (language === "hi") return "माँगी गई गणना तैयार है।";
      if (language === "kn") return "ಕೇಳಿದ ಲೆಕ್ಕ ಸಿದ್ಧವಾಗಿದೆ.";
      return "The requested calculation is ready.";
  }
}

function numericTokens(value: unknown): Set<string> {
  const found = JSON.stringify(value).match(/-?\d+(?:\.\d+)?/g) ?? [];
  return new Set(found.flatMap((x) => [x, String(Math.round(Number(x) * 100) / 100)]));
}

/** Rejects invented quantities while allowing dates and numbers already present in the question/result. */
export function isGroundedAnswer(answer: string, result: OwnerToolResult, question: string): boolean {
  const allowed = numericTokens({ result, question });
  return (answer.match(/-?\d+(?:\.\d+)?/g) ?? []).every((value) => allowed.has(value) || allowed.has(String(Math.round(Number(value) * 100) / 100)));
}
