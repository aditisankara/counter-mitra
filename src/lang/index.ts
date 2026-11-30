import type { LangPack } from "./types";
import { defaultPack } from "./packs/default";
import { kannadaPack } from "./packs/kannada";

export type { LangPack, CanonicalUnit, LangPhrases } from "./types";
export { defaultPack } from "./packs/default";
export { kannadaPack } from "./packs/kannada";
export { templatePack } from "./packs/template";
export { responseFor, baseLang, type ResponseLocale } from "./responses";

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
