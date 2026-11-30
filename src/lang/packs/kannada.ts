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

  // Common standalone number words. Digits-first: the engine usually returns
  // digits, so this stays small. VERIFY all romanisation/spelling.
  numberWords: {
    "ಒಂದು": 1, "ಎರಡು": 2, "ಮೂರು": 3, "ನಾಲ್ಕು": 4, "ಐದು": 5,
    "ಆರು": 6, "ಏಳು": 7, "ಎಂಟು": 8, "ಒಂಬತ್ತು": 9, "ಹತ್ತು": 10,
    "ಇಪ್ಪತ್ತು": 20, "ಐವತ್ತು": 50, "ನೂರು": 100, // VERIFY
  },

  // Fraction / quantity words -> multiplier. VERIFY: these are easy to get wrong.
  fractionWords: {
    "ಅರ್ಧ": 0.5, // half
    "ಕಾಲು": 0.25, // VERIFY: kaalu = 1/4 (also means "leg")
    "ಮುಕ್ಕಾಲು": 0.75, // VERIFY: mukkaalu = 3/4
    "ವರೆ": 0.5, // VERIFY: "vare" = "and a half" (e.g. ಒಂದೂವರೆ = 1.5)
  },

  // Unit words -> canonical unit. VERIFY romanised/English borrowings.
  unitWords: {
    "ಕೆಜಿ": "kg", "ಕಿಲೋ": "kg", "ಕಿಲೋಗ್ರಾಂ": "kg", // VERIFY
    "ಗ್ರಾಂ": "g", "ಗ್ರಾಮ್": "g", // VERIFY
    "ಲೀಟರ್": "litre", // VERIFY
    "ಎಂಎಲ್": "ml", // VERIFY
    "ತುಂಡು": "piece", "ಪೀಸ್": "piece", // VERIFY: tunDu/piece
    "ಡಜನ್": "dozen", // VERIFY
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
  },
};
