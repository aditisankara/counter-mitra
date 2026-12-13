// A LangPack is a small, EDITABLE interpretation config — not a speech engine.
// Wispr Flow handles speech->text in any language; this pack only tells the
// parser how to read numbers, fractions and units out of the transcript, plus
// the yes/no/cancel words and the phrases we speak back.
//
// Digits-first: Wispr usually emits digits ("48") for spoken numbers, so
// numberWords can stay sparse. Everything here is overridable per language.

/** Units the parser recognises. Converted to an item's BaseUnit downstream. */
export type CanonicalUnit = "kg" | "g" | "litre" | "ml" | "piece" | "dozen" | "bunch";

export interface LangPhrases {
  /** {item} {price} -> e.g. "Sugar, 45 rupees". */
  price: string;
  /** {item} {price} {unit} -> "Sugar, 45 rupees per kg". */
  perUnit: string;
  /** Said when the item isn't in the list. */
  unknown: string;
  /** Said on silence / nothing recognised. */
  sayAgain: string;
  /** Said when several variants match. */
  chooseVariant: string;
  /** {item} {price} -> owner update read-back, expects confirm. */
  confirmUpdate: string;
  /** Said after a confirmed update. */
  updateDone: string;
  /** Shown and said after a price the owner has not checked yet (a starter estimate). */
  unchecked: string;
}

export interface LangPack {
  /** Stable id stored in settings.langPackId. */
  id: string;
  /** Human label for the owner's settings screen. */
  label: string;
  /**
   * ISO 639-1 codes passed to Wispr `language`. A single entry forces that
   * language; empty array = autodetect (less accurate per Wispr docs).
   */
  recognitionLanguages: string[];
  /** BCP-47 locales for the device TTS fallback, best-effort in order. */
  ttsLocales: string[];
  /** Native digit glyph -> ASCII digit. Applied before any number parsing. */
  digitMap: Record<string, string>;
  /** Spelled-out numbers -> value. Sparse is fine (digits-first). */
  numberWords: Record<string, number>;
  /** Fraction/quantity words -> multiplier, e.g. "paav" -> 0.25. */
  fractionWords: Record<string, number>;
  /** Unit words (any script/romanisation) -> canonical unit. */
  unitWords: Record<string, CanonicalUnit>;
  /** Words meaning yes/confirm. */
  yesWords: string[];
  /** Words meaning no. */
  noWords: string[];
  /** Words meaning cancel/stop. */
  cancelWords: string[];
  /** Phrases that mark an utterance as a price update ("is now", "ab"). */
  updateKeywords: string[];
  phrases: LangPhrases;
}
