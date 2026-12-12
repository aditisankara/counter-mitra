import type { Item } from "../db/types";
import { FIRST_CATALOGUE } from "./fixtures/firstCatalogue";
import { defaultPack } from "../lang/packs/default";
import { buildMatchIndex } from "./match";
import type { ParseContext } from "./parse";

/** Test items (the first built-in list) with stable ids assigned (1-based), as if loaded from the DB. */
export function seedItemsWithIds(now = 0): Item[] {
  return FIRST_CATALOGUE.map((s, i) => ({
    ...s,
    id: i + 1,
    createdAt: now,
    updatedAt: now,
  }));
}

/** A ready parse context over the seeded items + default pack. */
export function testContext(threshold = 0.62): ParseContext {
  const items = seedItemsWithIds();
  return {
    pack: defaultPack,
    index: buildMatchIndex(items, defaultPack),
    threshold,
  };
}

/** Look up a seeded item id by display name (for assertions). */
export function idOf(name: string): number {
  const items = seedItemsWithIds();
  const found = items.find((i) => i.name === name);
  if (!found) throw new Error(`no seed item named ${name}`);
  return found.id as number;
}
