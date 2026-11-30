import type { LangPack } from "./types";
import { defaultPack } from "./packs/default";

export type { LangPack, CanonicalUnit, LangPhrases } from "./types";
export { defaultPack } from "./packs/default";
export { templatePack } from "./packs/template";

// Registry of installed packs. Add new languages here (see packs/template.ts).
// The template pack is intentionally NOT registered — it is a scaffold only.
const PACKS: Record<string, LangPack> = {
  [defaultPack.id]: defaultPack,
};

export const DEFAULT_PACK_ID = defaultPack.id;

export function getPack(id: string): LangPack {
  return PACKS[id] ?? defaultPack;
}

export function listPacks(): LangPack[] {
  return Object.values(PACKS);
}
