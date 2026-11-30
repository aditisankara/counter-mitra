import { db, getSettings } from "./db";
import type { Item, PriceChange } from "./types";

// ~30 common kirana staples with PLACEHOLDER prices. The owner replaces prices
// on first run via Owner mode. Aliases include English + romanised Hindi + some
// Devanagari so both typed-script and spoken forms match.
//
// VERIFY: Romanised/Devanagari aliases below are common spellings I am reasonably
// confident about, but a native speaker should confirm regional wording before a
// real shop uses them. Spellings I am less sure of are tagged `// VERIFY:` inline.
// The owner can add/remove aliases freely in the list editor, so these are seeds,
// not final.

type SeedItem = Omit<Item, "id" | "createdAt" | "updatedAt">;

export const SEED_ITEMS: SeedItem[] = [
  // VERIFY: Kannada aliases (ಕನ್ನಡ) added to common items as examples — confirm with a native speaker.
  { name: "Sugar", aliases: ["cheeni", "chini", "shakkar", "चीनी", "ಸಕ್ಕರೆ", "sakkare"], baseUnit: "kg", pricePerUnit: 45, variantGroup: null }, // VERIFY: sakkare romanised Kannada
  { name: "Salt", aliases: ["namak", "नमक", "ಉಪ್ಪು", "uppu"], baseUnit: "kg", pricePerUnit: 25, variantGroup: null }, // VERIFY: uppu
  { name: "Wheat flour", aliases: ["atta", "gehu atta", "gehun", "आटा", "ಗೋಧಿ ಹಿಟ್ಟು", "godhi hittu"], baseUnit: "kg", pricePerUnit: 42, variantGroup: null }, // VERIFY: godhi hittu Kannada
  { name: "Gram flour", aliases: ["besan", "बेसन", "ಕಡಲೆ ಹಿಟ್ಟು", "kadale hittu"], baseUnit: "kg", pricePerUnit: 95, variantGroup: null }, // VERIFY: kadale hittu
  { name: "Semolina", aliases: ["suji", "sooji", "rava", "सूजी", "ರವೆ", "rave"], baseUnit: "kg", pricePerUnit: 55, variantGroup: null }, // VERIFY: rava/sooji/rave regional naming
  { name: "Poha", aliases: ["poha", "chiwda", "पोहा", "ಅವಲಕ್ಕಿ", "avalakki"], baseUnit: "kg", pricePerUnit: 60, variantGroup: null }, // VERIFY: chiwda; avalakki Kannada

  // Rice — a variant group: several grades the helper may need to choose between.
  { name: "Basmati rice", aliases: ["basmati", "basmati chawal", "chawal", "chaawal", "चावल", "ಅಕ್ಕಿ", "akki"], baseUnit: "kg", pricePerUnit: 110, variantGroup: "rice" }, // VERIFY: akki romanised Kannada
  { name: "Sona Masoori rice", aliases: ["sona masoori", "sona masuri", "chawal", "चावल", "ಅಕ್ಕಿ", "akki"], baseUnit: "kg", pricePerUnit: 70, variantGroup: "rice" }, // VERIFY: Masoori vs Masuri
  { name: "Idli rice", aliases: ["idli rice", "idli chawal", "chawal", "ಅಕ್ಕಿ", "akki"], baseUnit: "kg", pricePerUnit: 65, variantGroup: "rice" },

  // Dals
  { name: "Toor dal", aliases: ["toor", "tur", "arhar", "arhar dal", "तूर दाल", "ತೊಗರಿ ಬೇಳೆ", "togari bele"], baseUnit: "kg", pricePerUnit: 140, variantGroup: "dal" }, // VERIFY: togari bele Kannada
  { name: "Moong dal", aliases: ["moong", "mung", "moong dal", "मूंग दाल", "ಹೆಸರು ಬೇಳೆ", "hesaru bele"], baseUnit: "kg", pricePerUnit: 120, variantGroup: "dal" }, // VERIFY: hesaru bele
  { name: "Chana dal", aliases: ["chana", "chana dal", "चना दाल", "ಕಡಲೆ ಬೇಳೆ", "kadale bele"], baseUnit: "kg", pricePerUnit: 95, variantGroup: "dal" }, // VERIFY: kadale bele
  { name: "Urad dal", aliases: ["urad", "urad dal", "उड़द दाल", "ಉದ್ದಿನ ಬೇಳೆ", "uddina bele"], baseUnit: "kg", pricePerUnit: 130, variantGroup: "dal" }, // VERIFY: uddina bele
  { name: "Masoor dal", aliases: ["masoor", "masur", "masoor dal", "मसूर दाल", "ಮಸೂರ ಬೇಳೆ", "masoora bele"], baseUnit: "kg", pricePerUnit: 100, variantGroup: "dal" }, // VERIFY: masoora bele

  // Oils — a variant group: brands/types shown as a choice.
  { name: "Mustard oil", aliases: ["sarson tel", "sarson ka tel", "mustard oil", "tel", "सरसों तेल", "ಎಣ್ಣೆ", "enne"], baseUnit: "litre", pricePerUnit: 150, variantGroup: "oil" }, // VERIFY: enne romanised Kannada
  { name: "Refined oil", aliases: ["refined oil", "refined tel", "tel", "रिफाइंड तेल", "ಎಣ್ಣೆ", "enne"], baseUnit: "litre", pricePerUnit: 135, variantGroup: "oil" },
  { name: "Sunflower oil", aliases: ["sunflower oil", "surajmukhi tel", "tel", "ಎಣ್ಣೆ", "enne"], baseUnit: "litre", pricePerUnit: 145, variantGroup: "oil" }, // VERIFY: surajmukhi spelling
  { name: "Ghee", aliases: ["ghee", "desi ghee", "घी", "ತುಪ್ಪ", "tuppa"], baseUnit: "litre", pricePerUnit: 600, variantGroup: null }, // VERIFY: tuppa Kannada

  { name: "Milk", aliases: ["doodh", "dudh", "milk", "दूध", "ಹಾಲು", "haalu"], baseUnit: "litre", pricePerUnit: 60, variantGroup: null }, // VERIFY: haalu
  { name: "Tea leaves", aliases: ["chai patti", "chai", "chaai", "tea", "चाय पत्ती", "ಟೀ ಪುಡಿ", "tea pudi", "ಚಹಾ"], baseUnit: "kg", pricePerUnit: 320, variantGroup: null }, // VERIFY: tea pudi / chaha Kannada

  // Spices
  // Prices are demo placeholders for loose, non-branded stock. The owner should
  // replace them with the shop's actual purchase-based prices before real use.
  { name: "Turmeric powder", aliases: ["haldi", "haldi powder", "हल्दी", "arishina", "ಅರಿಶಿನ"], baseUnit: "kg", pricePerUnit: 240, variantGroup: null },
  { name: "Red chilli powder", aliases: ["lal mirch", "mirch", "mirchi", "लाल मिर्च", "menasina pudi", "ಮೆಣಸಿನ ಪುಡಿ"], baseUnit: "kg", pricePerUnit: 300, variantGroup: null },
  { name: "Coriander powder", aliases: ["dhaniya", "dhania powder", "धनिया", "kottambari pudi", "ಕೊತ್ತಂಬರಿ ಪುಡಿ"], baseUnit: "kg", pricePerUnit: 180, variantGroup: null },
  { name: "Cumin seeds", aliases: ["jeera", "zeera", "जीरा", "jeerige", "ಜೀರಿಗೆ"], baseUnit: "kg", pricePerUnit: 400, variantGroup: null },
  { name: "Mustard seeds", aliases: ["rai", "sarson", "राई", "sasive", "ಸಾಸಿವೆ"], baseUnit: "kg", pricePerUnit: 140, variantGroup: null },
  { name: "Kesar", aliases: ["saffron", "kesar", "केसर", "ಕೇಸರಿ", "ಕುಂಕುಮ ಕೇಸರಿ"], baseUnit: "g", pricePerUnit: 300, variantGroup: null },
  { name: "Cardamom", aliases: ["cardamom", "elaichi", "elachi", "ilaychi", "इलायची", "elakki", "ಏಲಕ್ಕಿ"], baseUnit: "kg", pricePerUnit: 2400, variantGroup: null },
  { name: "Black pepper", aliases: ["pepper", "black pepper", "kali mirch", "kaali mirch", "काली मिर्च", "menasu", "kaalu menasu", "ಮೆಣಸು", "ಕಾಳು ಮೆಣಸು"], baseUnit: "kg", pricePerUnit: 700, variantGroup: null },
  { name: "Clove", aliases: ["clove", "cloves", "laung", "lavang", "lavanga", "लौंग", "ಲವಂಗ"], baseUnit: "kg", pricePerUnit: 1000, variantGroup: null },
  { name: "Cinnamon", aliases: ["cinnamon", "dalchini", "दालचीनी", "chakke", "ಚಕ್ಕೆ"], baseUnit: "kg", pricePerUnit: 500, variantGroup: null },
  { name: "Fennel seeds", aliases: ["fennel", "fennel seeds", "saunf", "sounf", "सौंफ", "sompu", "ಸೋಂಪು"], baseUnit: "kg", pricePerUnit: 300, variantGroup: null },
  { name: "Fenugreek seeds", aliases: ["fenugreek", "fenugreek seeds", "methi", "मेथी", "menthya", "ಮೆಂತ್ಯ"], baseUnit: "kg", pricePerUnit: 150, variantGroup: null },
  { name: "Ajwain", aliases: ["ajwain", "carom", "carom seeds", "अजवाइन", "om kaalu", "ಓಮ ಕಾಳು"], baseUnit: "kg", pricePerUnit: 400, variantGroup: null },
  { name: "Nutmeg", aliases: ["nutmeg", "jaiphal", "jayphal", "जायफल", "jayikayi", "ಜಾಯಿಕಾಯಿ"], baseUnit: "piece", pricePerUnit: 50, variantGroup: null },
  { name: "Mace", aliases: ["mace", "javitri", "जावित्री", "japatre", "ಜಾಪತ್ರೆ"], baseUnit: "g", pricePerUnit: 10, variantGroup: null },
  { name: "Poppy seeds", aliases: ["poppy", "poppy seeds", "khus khus", "खसखस", "gasagase", "ಗಸಗಸೆ"], baseUnit: "kg", pricePerUnit: 1600, variantGroup: null },
  { name: "Sesame seeds", aliases: ["sesame", "sesame seeds", "til", "तिल", "ellu", "ಎಳ್ಳು"], baseUnit: "kg", pricePerUnit: 250, variantGroup: null },

  // Vegetables (by weight)
  { name: "Onion", aliases: ["pyaaz", "pyaz", "kanda", "onion", "प्याज", "ಈರುಳ್ಳಿ", "eerulli"], baseUnit: "kg", pricePerUnit: 30, variantGroup: null }, // VERIFY: kanda; ಈರುಳ್ಳಿ/eerulli Kannada
  { name: "Potato", aliases: ["aloo", "alu", "batata", "potato", "आलू", "ಆಲೂಗಡ್ಡೆ", "alugadde"], baseUnit: "kg", pricePerUnit: 28, variantGroup: null }, // VERIFY: batata; ಆಲೂಗಡ್ಡೆ/alugadde Kannada
  { name: "Tomato", aliases: ["tamatar", "tamaatar", "tomato", "टमाटर", "ಟೊಮೇಟೊ"], baseUnit: "kg", pricePerUnit: 35, variantGroup: null }, // VERIFY: ಟೊಮೇಟೊ Kannada
  { name: "Garlic", aliases: ["lahsun", "lehsun", "garlic", "लहसुन", "ಬೆಳ್ಳುಳ್ಳಿ", "belluli"], baseUnit: "kg", pricePerUnit: 160, variantGroup: null }, // VERIFY: belluli Kannada
  { name: "Ginger", aliases: ["adrak", "ginger", "अदरक", "ಶುಂಠಿ", "shunthi"], baseUnit: "kg", pricePerUnit: 120, variantGroup: null }, // VERIFY: shunthi Kannada

  // Count items
  { name: "Eggs", aliases: ["anda", "ande", "egg", "eggs", "अंडा", "ಮೊಟ್ಟೆ", "motte"], baseUnit: "piece", pricePerUnit: 7, variantGroup: null }, // VERIFY: motte Kannada
  { name: "Soap bar", aliases: ["sabun", "saboon", "soap", "साबुन", "ಸಾಬೂನು", "sabunu", "ಸೋಪು"], baseUnit: "piece", pricePerUnit: 35, variantGroup: null }, // VERIFY: sabunu/sopu Kannada
  { name: "Matchbox", aliases: ["maachis", "machis", "matchbox", "माचिस", "ಬೆಂಕಿ ಕಡ್ಡಿ", "benki kaddi", "ಬೆಂಕಿಪೊಟ್ಟಣ"], baseUnit: "piece", pricePerUnit: 2, variantGroup: null }, // VERIFY: benki kaddi Kannada
];

/**
 * Populate the DB on first run only. Idempotent: does nothing if items exist.
 * Returns the number of items seeded (0 if already populated).
 */
export async function seedIfEmpty(now = Date.now()): Promise<number> {
  await getSettings(); // ensure settings row exists
  const count = await db.items.count();
  if (count > 0) return 0;

  return db.transaction("rw", db.items, db.priceHistory, async () => {
    let seeded = 0;
    for (const s of SEED_ITEMS) {
      const id = (await db.items.add({
        ...s,
        createdAt: now,
        updatedAt: now,
      })) as number;
      const history: PriceChange = {
        itemId: id,
        oldPrice: null,
        newPrice: s.pricePerUnit,
        changedAt: now,
        source: "seed",
      };
      await db.priceHistory.add(history);
      seeded++;
    }
    return seeded;
  });
}

/**
 * Replace the item catalogue with the current seed (picks up new aliases, etc.).
 * Wipes items + price history ONLY — settings (owner PIN, language pack), lookup
 * logs and the missing list are kept. Returns the number of items seeded.
 */
export async function reseedItems(now = Date.now()): Promise<number> {
  await db.transaction("rw", db.items, db.priceHistory, async () => {
    await db.items.clear();
    await db.priceHistory.clear();
  });
  return seedIfEmpty(now);
}
