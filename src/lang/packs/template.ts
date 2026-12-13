import type { LangPack } from "../types";

/**
 * TEMPLATE for adding a new language. Copy this file, rename it, give it a
 * unique `id`, fill every field, and register it in ../index.ts.
 *
 * Rules (from the project brief):
 *  - Do NOT invent spellings. If unsure of a word, leave it out or tag it
 *    `// VERIFY:` and have a native speaker confirm before shop use.
 *  - Digits-first: Wispr usually returns digits for spoken numbers, so
 *    `numberWords` can stay small. Prioritise `fractionWords` and `unitWords`.
 *  - `recognitionLanguages` uses ISO 639-1 codes (e.g. "ta" for Tamil). A single
 *    entry forces that language in Wispr; multiple = expected set; [] = autodetect.
 *  - Keep all keys lowercase; the parser lowercases transcripts before matching.
 */
export const templatePack: LangPack = {
  id: "TEMPLATE-change-me",
  label: "New language (template)",

  recognitionLanguages: [
    /* e.g. "ta" */
  ],
  ttsLocales: [
    /* e.g. "ta-IN", "en-IN" — best-effort order for device TTS fallback */
  ],

  // Native digit glyphs -> ASCII. e.g. Tamil: "௦":"0" ... "௯":"9".
  digitMap: {},

  // Spelled-out numbers -> value. Keep only what Wispr won't already digitise.
  numberWords: {},

  // Fraction/quantity words -> multiplier. e.g. local "quarter" -> 0.25.
  fractionWords: {},

  // Unit words (any script) -> canonical unit: kg | g | litre | ml | piece | dozen.
  unitWords: {},

  yesWords: [],
  noWords: [],
  cancelWords: [],

  // Words that mark an utterance as a price UPDATE (owner mode).
  updateKeywords: [],

  // Spoken/shown responses. Keep {item} {price} {unit} placeholders.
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
