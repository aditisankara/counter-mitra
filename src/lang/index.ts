import type { LangPack } from "./types";
import { defaultPack } from "./packs/default";
import { kannadaPack } from "./packs/kannada";

export type { LangPack, CanonicalUnit, LangPhrases } from "./types";
export { defaultPack } from "./packs/default";
export { kannadaPack } from "./packs/kannada";
export { templatePack } from "./packs/template";
export { responseFor, replyLanguageFor, baseLang, type ResponseLocale } from "./responses";

// Registry of installed packs. Add new languages here (see packs/template.ts).
// The template pack is intentionally NOT registered — it is a scaffold only.
const PACKS: Record<string, LangPack> = {
  [defaultPack.id]: defaultPack,
  [kannadaPack.id]: kannadaPack,
};

export const DEFAULT_PACK_ID = defaultPack.id;

export function getPack(id: string): LangPack {
  return PACKS[id] ?? defaultPack;
}

export function listPacks(): LangPack[] {
  return Object.values(PACKS);
}

// A single pack that merges every installed pack's digit map, number/fraction/
// unit words and yes/no/cancel/update cues. Used for PARSING only, so the
// counter reads numbers and units in ANY installed language without the owner
// selecting a pack. Item matching is already language-agnostic (aliases live on
// the items); replies follow the detected language (see responses.ts).
let universal: LangPack | null = null;

export function universalPack(): LangPack {
  if (universal) return universal;
  const packs = Object.values(PACKS);
  const mergeMap = <T>(get: (p: LangPack) => Record<string, T>): Record<string, T> =>
    Object.assign({}, ...packs.map(get));
  const mergeList = (get: (p: LangPack) => string[]): string[] =>
    Array.from(new Set(packs.flatMap(get)));

  universal = {
    id: "universal",
    label: "Universal (all languages)",
    recognitionLanguages: mergeList((p) => p.recognitionLanguages),
    ttsLocales: defaultPack.ttsLocales,
    digitMap: mergeMap((p) => p.digitMap),
    numberWords: mergeMap((p) => p.numberWords),
    fractionWords: mergeMap((p) => p.fractionWords),
    unitWords: mergeMap((p) => p.unitWords),
    yesWords: mergeList((p) => p.yesWords),
    noWords: mergeList((p) => p.noWords),
    cancelWords: mergeList((p) => p.cancelWords),
    updateKeywords: mergeList((p) => p.updateKeywords),
    // Phrases aren't used for parsing; the reply language comes from responses.ts.
    phrases: defaultPack.phrases,
  };
  return universal;
}
