import type { LangPhrases } from "./types";
import { defaultPack } from "./packs/default";
import { kannadaPack } from "./packs/kannada";

// Spoken/shown reply phrases per language, so the counter answers in the SAME
// language the question was detected in (Sarvam returns detected_language).
// Add a language here to answer in it. The price digits are language-neutral.

// VERIFY: Hindi phrases — confirm wording/politeness with a native speaker.
const HINDI_PHRASES: LangPhrases = {
  price: "{item}, {price} रुपये",
  perUnit: "{item}, {price} रुपये प्रति {unit}",
  unknown: "पता नहीं, मालिक से पूछो।",
  sayAgain: "फिर से बोलो।",
  chooseVariant: "कौन सा?",
  confirmUpdate: "{item} अब {price} रुपये। सही?",
  updateDone: "हो गया। {item} बदल गया।",
};

export interface ResponseLocale {
  phrases: LangPhrases;
  /** BCP-47 voices for device TTS, best-effort in order. */
  ttsLocales: string[];
}

const RESPONSES: Record<string, ResponseLocale> = {
  en: { phrases: defaultPack.phrases, ttsLocales: ["en-IN", "en-US"] },
  hi: { phrases: HINDI_PHRASES, ttsLocales: ["hi-IN", "en-IN"] },
  kn: { phrases: kannadaPack.phrases, ttsLocales: ["kn-IN", "en-IN"] },
};

/** "kn-IN" -> "kn"; "" / null -> "". */
export function baseLang(code?: string | null): string {
  return (code ?? "").toLowerCase().split("-")[0];
}

/**
 * Pick the reply phrases + TTS voice for a detected language. Falls back to the
 * given pack (the active one) when we have no phrases for that language — e.g.
 * Tamil today answers in the fallback, not Tamil, since there's no Tamil set yet.
 */
export function responseFor(
  detectedLanguage: string | null | undefined,
  fallback: ResponseLocale,
): ResponseLocale {
  return RESPONSES[baseLang(detectedLanguage)] ?? fallback;
}
