import { HINDI_NUMBERS } from "../numberWords";
import type { LangPack } from "../types";

// English number-word atoms, composed in code so there are no transcription
// typos. The parser composes multi-word numbers ("forty eight" = 40 + 8).
const EN_NUMBER_WORDS: Record<string, number> = (() => {
  const m: Record<string, number> = {};
  const ones = [
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight",
    "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
    "sixteen", "seventeen", "eighteen", "nineteen",
  ];
  ones.forEach((w, i) => (m[w] = i));
  const tens: [string, number][] = [
    ["twenty", 20], ["thirty", 30], ["forty", 40], ["fifty", 50],
    ["sixty", 60], ["seventy", 70], ["eighty", 80], ["ninety", 90],
  ];
  tens.forEach(([w, n]) => (m[w] = n));
  m["hundred"] = 100;
  m["thousand"] = 1000;
  return m;
})();

// A few whole Hindi number words that may appear as words rather than digits.
// Hindi numbers are NOT compositional (48 = "adtalis", one word), so we rely on
// Wispr emitting digits for most values and only list very common standalone ones.
// VERIFY: confirm these romanisations with a native speaker.
const HI_COMMON_NUMBERS: Record<string, number> = {
  ...HINDI_NUMBERS,
  "हज़ार": 1000, "हजार": 1000, hazaar: 1000, hazar: 1000,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5,
  chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10, // VERIFY romanisations
  "सौ": 100,
  bees: 20, pachaas: 50, pachas: 50, sau: 100, // VERIFY
};

export const defaultPack: LangPack = {
  id: "generic-indic-en",
  label: "English + Hindi (generic, digits-first)",
  // Autodetect across languages; the lab page can narrow this (e.g. ["hi","en"]).
  recognitionLanguages: ["hi", "en"],
  ttsLocales: ["hi-IN", "en-IN", "en-US"],

  // Devanagari digits -> ASCII. (Add more scripts in a derived pack.)
  // VERIFY: Devanagari digit glyphs confirmed; extend for Tamil/Telugu/etc.
  digitMap: {
    "०": "0", "१": "1", "२": "2", "३": "3", "४": "4",
    "५": "5", "६": "6", "७": "7", "८": "8", "९": "9",
  },

  numberWords: { ...EN_NUMBER_WORDS, ...HI_COMMON_NUMBERS },

  // Fraction / quantity words -> multiplier of the stated (or base) unit.
  fractionWords: {
    quarter: 0.25,
    half: 0.5,
    "three quarter": 0.75,
    "three quarters": 0.75,
    paav: 0.25, // common: 1/4 kg
    pav: 0.25,
    "पाव": 0.25, "आधा": 0.5, "आधी": 0.5, "पौन": 0.75, "सवा": 1.25, "डेढ़": 1.5, "ढाई": 2.5,
    aadha: 0.5, // 1/2
    adha: 0.5,
    aadhaa: 0.5,
    paun: 0.75, // VERIFY: paun = 3/4
    sava: 1.25, // VERIFY: sawa = 1 + 1/4
    sawa: 1.25, // VERIFY
    dedh: 1.5, // VERIFY: dedh/derh = 1.5
    derh: 1.5, // VERIFY
    dhai: 2.5, // VERIFY: dhai = 2.5
    adhai: 2.5, // VERIFY
  },

  unitWords: {
    kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg",
    kilograms: "kg", "kilo gram": "kg", केजी: "kg", किलो: "kg", // VERIFY: किलो/केजी
    g: "g", gm: "g", gms: "g", gram: "g", grams: "g", gramme: "g", ग्राम: "g", // VERIFY: ग्राम
    litre: "litre", litres: "litre", liter: "litre", liters: "litre",
    l: "litre", ltr: "litre", लीटर: "litre", // VERIFY: लीटर
    ml: "ml", milliliter: "ml", millilitre: "ml",
    piece: "piece", pieces: "piece", pcs: "piece", pc: "piece",
    nag: "piece", adad: "piece", // VERIFY: nag/adad regional for "piece"
    bunch: "bunch", bunches: "bunch", gaddi: "bunch", "गड्डी": "bunch", guchha: "bunch", "गुच्छा": "bunch", // VERIFY
    dozen: "dozen", dozens: "dozen", darjan: "dozen", दर्जन: "dozen", // VERIFY: darjan/दर्जन
  },

  // VERIFY: Hindi romanisations below — confirm with a native speaker.
  yesWords: ["yes", "yeah", "yep", "ok", "okay", "correct", "right", "haan", "han", "ha", "theek", "sahi", "ji", "ji haan"],
  noWords: ["no", "nope", "wrong", "nahi", "nahin", "galat"],
  cancelWords: ["cancel", "stop", "band", "ruko", "rehne do", "chhodo"],
  updateKeywords: ["is now", "becomes", "update", "set", "new rate", "ab", "ho gaya", "kardo", "ka rate", "naya rate", "bhav"], // VERIFY: romanised update cues

  phrases: {
    price: "{item}, {price} rupees",
    perUnit: "{item}, {price} rupees per {unit}",
    unknown: "Don't know. Please ask the owner.",
    sayAgain: "Say it again.",
    chooseVariant: "Which one?",
    confirmUpdate: "{item} is now {price} rupees. Correct?",
    updateDone: "Done. {item} updated.",
    unchecked: "Price not checked by owner.",
  },
};
