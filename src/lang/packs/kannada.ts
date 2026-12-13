import { KANNADA_NUMBERS } from "../numberWords";
import type { LangPack } from "../types";

// Kannada interpretation pack (ಕನ್ನಡ).
//
// VERIFY: Every Kannada string in this file was generated, not confirmed by a
// native speaker. The Unicode digit glyphs (೦–೯) are certain; the WORDS below —
// numbers, fractions, units, yes/no/cancel, update cues and the spoken phrases —
// MUST be reviewed and corrected by a Kannada speaker before shop use. Spellings
// I am least sure of are tagged `// VERIFY:` inline; treat the whole file as
// provisional. The parser keeps Kannada script as-is (no transliteration), so
// keys here are matched against Kannada-script transcripts directly.

export const kannadaPack: LangPack = {
  id: "kannada",
  label: "Kannada (ಕನ್ನಡ)",
  // Force Kannada; include English for code-mixed speech.
  recognitionLanguages: ["kn", "en"],
  ttsLocales: ["kn-IN", "en-IN"],

  // Kannada digits -> ASCII. (Glyphs confirmed; U+0CE6–U+0CEF.)
  digitMap: {
    "೦": "0", "೧": "1", "೨": "2", "೩": "3", "೪": "4",
    "೫": "5", "೬": "6", "೭": "7", "೮": "8", "೯": "9",
  },

  // Number words in BOTH native script and romanised form (the STT may return
  // either). Digits-first keeps this small. VERIFY all romanisations.
  numberWords: {
    ...KANNADA_NUMBERS,
    "ಒಂದು": 1, "ಎರಡು": 2, "ಮೂರು": 3, "ನಾಲ್ಕು": 4, "ಐದು": 5,
    "ಆರು": 6, "ಏಳು": 7, "ಎಂಟು": 8, "ಒಂಬತ್ತು": 9, "ಹತ್ತು": 10,
    "ಹನ್ನೊಂದು": 11, "ಹನ್ನೆರಡು": 12, "ಹದಿಮೂರು": 13, "ಹದಿನಾಲ್ಕು": 14,
    "ಹದಿನೈದು": 15, "ಹದಿನಾರು": 16, "ಹದಿನೇಳು": 17, "ಹದಿನೆಂಟು": 18,
    "ಹತ್ತೊಂಬತ್ತು": 19, "ಇಪ್ಪತ್ತು": 20, "ಮೂವತ್ತು": 30, "ನಲವತ್ತು": 40,
    "ಐವತ್ತು": 50, "ಅರವತ್ತು": 60, "ಎಪ್ಪತ್ತು": 70, "ಎಂಬತ್ತು": 80,
    "ತೊಂಬತ್ತು": 90, "ನೂರು": 100,
    "ನೂರ": 100, "ಇನ್ನೂರು": 200, "ಇನ್ನೂರ": 200, "ಮುನ್ನೂರು": 300, "ಮುನ್ನೂರ": 300, "ನಾನೂರು": 400, "ಐನೂರು": 500, "ಐನೂರ": 500, "ಸಾವಿರ": 1000, "ಸಾವಿರದ": 1000, "ನೂರಾ": 100, // VERIFY
    ondu: 1, eradu: 2, mooru: 3, naalku: 4, aidu: 5, aaru: 6, elu: 7,
    entu: 8, ombattu: 9, hattu: 10, ippattu: 20, aivattu: 50, nooru: 100, // VERIFY
  },

  // Fraction / quantity words -> multiplier (native + romanised). VERIFY.
  fractionWords: {
    "ಅರ್ಧ": 0.5, "ಕಾಲು": 0.25, "ಮುಕ್ಕಾಲು": 0.75, "ವರೆ": 0.5,
    ardha: 0.5, kaalu: 0.25, mukkaalu: 0.75, vare: 0.5, // VERIFY
  },

  // Unit words -> canonical unit. Includes romanised + the English/code-mixed
  // units (kg, kilo, gram, litre) that Indian shoppers use in every language.
  unitWords: {
    "ಕೆಜಿ": "kg", "ಕಿಲೋ": "kg", "ಕಿಲೋಗ್ರಾಂ": "kg", "ಕೆಜಿಗೆ": "kg", "ಕಿಲೋಗೆ": "kg",
    "ಗ್ರಾಂ": "g", "ಗ್ರಾಮ್": "g", "ಗ್ರಾಂಗೆ": "g", "ಗ್ರಾಮಿಗೆ": "g",
    "ಲೀಟರ್": "litre", "ಲೀಟರಿಗೆ": "litre", "ಎಂಎಲ್": "ml",
    "ತುಂಡು": "piece", "ಪೀಸ್": "piece", "ಪೀಸಿಗೆ": "piece", "ಡಜನ್": "dozen",
    "ಕಟ್ಟು": "bunch", kattu: "bunch", // VERIFY
    keji: "kg", kilo: "kg", kg: "kg", kilogram: "kg",
    graam: "g", gram: "g", gm: "g", liter: "litre", litre: "litre", ltr: "litre",
    ml: "ml", tundu: "piece", piece: "piece", dozen: "dozen", dajan: "dozen", // VERIFY
  },

  // VERIFY all of the following word lists with a native speaker.
  yesWords: ["ಹೌದು", "ಸರಿ", "ಓಕೆ", "ಆಯಿತು"], // haudu / sari / ok / aayitu
  noWords: ["ಇಲ್ಲ", "ಬೇಡ"], // illa / beda
  cancelWords: ["ರದ್ದು", "ನಿಲ್ಲಿಸಿ", "ಬೇಡ"], // raddu / nillisi / beda
  updateKeywords: ["ಈಗ", "ಬೆಲೆ", "ರೇಟ್", "ಆಗಿದೆ", "is now"], // eega / bele / rate / aagide

  // Spoken + shown responses. VERIFY wording and politeness.
  phrases: {
    price: "{item}, {price} ರೂಪಾಯಿ", // "<item>, <price> rupees"
    perUnit: "{item}, ಪ್ರತಿ {unit} {price} ರೂಪಾಯಿ", // "<item>, per <unit> <price> rupees"
    unknown: "ಗೊತ್ತಿಲ್ಲ, ಯಜಮಾನರನ್ನು ಕೇಳಿ.", // "Don't know, ask the owner." (ಯಜಮಾನ = boss/owner; or use ಅಂಗಡಿಯವರು = shopkeeper)
    sayAgain: "ಇನ್ನೊಮ್ಮೆ ಹೇಳಿ.", // "Say it again."
    chooseVariant: "ಯಾವುದು?", // "Which one?"
    confirmUpdate: "{item} ಈಗ {price} ರೂಪಾಯಿ. ಸರಿಯೇ?", // "<item> is now <price> rupees. Correct?"
    updateDone: "ಆಯಿತು. {item} ಬದಲಾಯಿಸಲಾಗಿದೆ.", // "Done. <item> updated."
    // VERIFY: new line, needs a native speaker's check and a recording.
    unchecked: "ಯಜಮಾನರು ಈ ಬೆಲೆ ನೋಡಿಲ್ಲ.", // "The owner has not checked this price."
  },
};
