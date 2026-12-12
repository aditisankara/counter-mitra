import type { BaseUnit } from "../db/types";
import { universalPack } from "../lang";
import type { CanonicalUnit } from "../lang/types";
import { extractNumeric, normalize, toBaseQuantity, tokenize } from "../parser";
import { buildLexicon } from "../parser/lexicon";

export interface VoiceItemDraft {
  name: string;
  aliases: string[];
  baseUnit: BaseUnit;
  /** Normalized price for one base unit. */
  pricePerUnit: number;
  /** What the owner actually quoted, for an honest confirmation read-back. */
  quotedPrice: number;
  quotedQuantity: number;
  quotedUnit: CanonicalUnit;
}

export type VoiceItemParse =
  | { ok: true; draft: VoiceItemDraft }
  | { ok: false; reason: string };

const DROP_WORDS = new Set([
  // English
  "add", "new", "item", "create", "price", "rate", "rupee", "rupees", "rs", "inr",
  "per", "each", "for", "is", "at", "of",
  // Hindi / romanised Hindi (Devanagari is normalised to Latin by the parser)
  "jodo", "jod", "naya", "nayi", "samaan", "rupaye", "rupaya", "ka", "ki", "ke",
  // Romanised Kannada
  "serisi", "hosa", "item", "bele", "rate", "rupayi", "prati",
  // Kannada script
  "ಸೇರಿಸಿ", "ಹೊಸ", "ಐಟಂ", "ವಸ್ತು", "ಬೆಲೆ", "ರೇಟ್", "ರೂಪಾಯಿ", "ರೂಪಾಯಿಗಳು", "ಪ್ರತಿ",
]);

interface SpiceTerms {
  name: string;
  aliases: string[];
}

/**
 * Common loose spices in the demo's three languages. These are aliases, not a
 * closed vocabulary: an owner can still create any unbranded item name.
 */
export const COMMON_SPICES: SpiceTerms[] = [
  { name: "Kesar", aliases: ["saffron", "kesar", "केसर", "ಕೇಸರಿ", "ಕುಂಕುಮ ಕೇಸರಿ"] },
  { name: "Cardamom", aliases: ["cardamom", "elaichi", "elachi", "ilaychi", "इलायची", "elakki", "ಏಲಕ್ಕಿ"] },
  { name: "Black pepper", aliases: ["pepper", "black pepper", "kali mirch", "kaali mirch", "काली मिर्च", "menasu", "kaalu menasu", "ಮೆಣಸು", "ಕಾಳು ಮೆಣಸು"] },
  { name: "Clove", aliases: ["clove", "cloves", "laung", "lavang", "lavanga", "लौंग", "ಲವಂಗ"] },
  { name: "Cinnamon", aliases: ["cinnamon", "dalchini", "दालचीनी", "chakke", "ಚಕ್ಕೆ"] },
  { name: "Fennel seeds", aliases: ["fennel", "fennel seeds", "saunf", "sounf", "सौंफ", "sompu", "ಸೋಂಪು"] },
  { name: "Fenugreek seeds", aliases: ["fenugreek", "fenugreek seeds", "methi", "मेथी", "menthya", "ಮೆಂತ್ಯ"] },
  { name: "Ajwain", aliases: ["ajwain", "carom", "carom seeds", "अजवाइन", "om kaalu", "ಓಮ ಕಾಳು"] },
  { name: "Nutmeg", aliases: ["nutmeg", "jaiphal", "jayphal", "जायफल", "jayikayi", "ಜಾಯಿಕಾಯಿ"] },
  { name: "Mace", aliases: ["mace", "javitri", "जावित्री", "japatre", "ಜಾಪತ್ರೆ"] },
  { name: "Poppy seeds", aliases: ["poppy", "poppy seeds", "khus khus", "खसखस", "gasagase", "ಗಸಗಸೆ"] },
  { name: "Sesame seeds", aliases: ["sesame", "sesame seeds", "til", "तिल", "ellu", "ಎಳ್ಳು"] },
];

function baseUnitFor(unit: CanonicalUnit): BaseUnit {
  if (unit === "g") return "g";
  if (unit === "kg") return "kg";
  if (unit === "bunch") return "bunch";
  if (unit === "piece" || unit === "dozen") return "piece";
  return "litre"; // litre / ml
}

function knownSpice(name: string): SpiceTerms | null {
  const pack = universalPack();
  const key = normalize(name, pack);
  for (const spice of COMMON_SPICES) {
    if ([spice.name, ...spice.aliases].some((term) => normalize(term, pack) === key)) {
      return spice;
    }
  }
  return null;
}

function displayName(normalizedName: string): string {
  return normalizedName.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

/** Parse a deliberately constrained "name + quantity/unit + price" utterance. */
export function parseVoiceItemCreation(raw: string): VoiceItemParse {
  const pack = universalPack();
  const normalized = normalize(raw, pack);
  if (!normalized) return { ok: false, reason: "Nothing was heard." };

  const lex = buildLexicon(pack);
  const { numbers, unit, remainder } = extractNumeric(tokenize(normalized), lex);
  if (!unit) {
    return { ok: false, reason: "Say a unit: gram, kg, litre, or piece." };
  }
  if (numbers.length === 0) {
    return { ok: false, reason: "Say the item's price." };
  }

  const nameText = remainder.filter((word) => !DROP_WORDS.has(word)).join(" ").trim();
  if (!nameText) return { ok: false, reason: "Say the item name before its price." };

  const quotedPrice = numbers[numbers.length - 1];
  const quotedQuantity = numbers.length >= 2 ? numbers[0] : 1;
  if (!(quotedPrice >= 0) || !(quotedQuantity > 0)) {
    return { ok: false, reason: "The quantity and price must be positive numbers." };
  }

  const baseUnit = baseUnitFor(unit);
  const quantityInBase = toBaseQuantity(quotedQuantity, unit, baseUnit);
  if (!quantityInBase) return { ok: false, reason: "That quantity and unit could not be read." };

  const spice = knownSpice(nameText);
  const name = spice?.name ?? displayName(nameText);
  const aliases = spice
    ? Array.from(new Set(spice.aliases.filter((alias) => normalize(alias, pack) !== normalize(name, pack))))
    : nameText === name ? [] : [nameText];

  return {
    ok: true,
    draft: {
      name,
      aliases,
      baseUnit,
      pricePerUnit: quotedPrice / quantityInBase,
      quotedPrice,
      quotedQuantity,
      quotedUnit: unit,
    },
  };
}
