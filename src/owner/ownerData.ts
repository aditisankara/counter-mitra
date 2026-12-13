import { isOwnerPrice } from "../db/confirmed";
import { db } from "../db/db";
import { SEED_ITEMS } from "../db/seed";
import type { BaseUnit, Item, PriceChange, Restock } from "../db/types";

const BASE_UNITS: BaseUnit[] = ["kg", "g", "litre", "piece", "bunch"];
const HISTORY_SOURCES = new Set<PriceChange["source"]>(["seed", "owner-voice", "owner-typed", "import"]);

function validPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

// ---------- pure helpers (testable without a DB) ----------

export interface ExportBundle {
  app: "counter-mitra";
  version: number;
  exportedAt: number;
  items: Item[];
  priceHistory: PriceChange[];
  restocks: Restock[];
}

export function serializeExport(
  items: Item[],
  priceHistory: PriceChange[],
  now = Date.now(),
  restocks: Restock[] = [],
): ExportBundle {
  return { app: "counter-mitra", version: 1, exportedAt: now, items, priceHistory, restocks };
}

export function validateItem(x: unknown): Item {
  const o = x as Record<string, unknown>;
  if (!o || typeof o.name !== "string" || !o.name.trim()) {
    throw new Error("item missing name");
  }
  const baseUnit = o.baseUnit as BaseUnit;
  if (!BASE_UNITS.includes(baseUnit)) {
    throw new Error(`item "${o.name}" has invalid baseUnit`);
  }
  const price = Number(o.pricePerUnit);
  if (!Number.isFinite(price) || price < 0) {
    throw new Error(`item "${o.name}" has invalid price`);
  }
  const aliases = Array.isArray(o.aliases)
    ? o.aliases.filter((a): a is string => typeof a === "string")
    : [];
  const now = Date.now();
  return {
    ...(Number.isInteger(o.id) && Number(o.id) > 0 ? { id: Number(o.id) } : {}),
    name: o.name.trim(),
    aliases,
    baseUnit,
    pricePerUnit: price,
    variantGroup: typeof o.variantGroup === "string" ? o.variantGroup : null,
    createdAt: typeof o.createdAt === "number" ? o.createdAt : now,
    updatedAt: typeof o.updatedAt === "number" ? o.updatedAt : now,
    ...(typeof o.confirmed === "boolean" ? { confirmed: o.confirmed } : {}),
  };
}

export function validatePriceChange(value: unknown): PriceChange {
  const row = value as Record<string, unknown>;
  const itemId = Number(row?.itemId);
  const oldPrice = row?.oldPrice == null ? null : Number(row.oldPrice);
  const newPrice = Number(row?.newPrice);
  const changedAt = Number(row?.changedAt);
  const source = row?.source as PriceChange["source"];
  if (!Number.isInteger(itemId) || itemId <= 0) throw new Error("price history has invalid item id");
  if (oldPrice != null && (!Number.isFinite(oldPrice) || oldPrice < 0)) throw new Error("price history has invalid old price");
  if (!Number.isFinite(newPrice) || newPrice < 0) throw new Error("price history has invalid new price");
  if (!Number.isFinite(changedAt) || changedAt <= 0) throw new Error("price history has invalid date");
  if (!HISTORY_SOURCES.has(source)) throw new Error("price history has invalid source");
  return { itemId, oldPrice, newPrice, changedAt, source };
}

export function validateRestock(value: unknown): Restock {
  const r = value as Record<string, unknown>;
  const quantity = Number(r?.quantity), at = Number(r?.at), cost = r?.cost == null ? null : Number(r.cost);
  if (typeof r?.itemName !== "string" || !r.itemName || !Number.isInteger(Number(r.itemId))) throw new Error("stock note has no item");
  if (!(quantity > 0) || !Number.isFinite(quantity)) throw new Error("stock note has invalid quantity");
  if (!(at > 0) || !Number.isFinite(at)) throw new Error("stock note has invalid date");
  if (!BASE_UNITS.includes(r.baseUnit as BaseUnit)) throw new Error("stock note has invalid unit");
  if (cost != null && (!Number.isFinite(cost) || cost < 0)) throw new Error("stock note has invalid cost");
  return {
    itemId: Number(r.itemId), itemName: r.itemName, quantity, baseUnit: r.baseUnit as BaseUnit, cost, at,
    priceThen: Number(r.priceThen) || 0, notedAt: Number(r.notedAt) || at, said: typeof r.said === "string" ? r.said : "",
  };
}

export function parseImport(text: string): {
  items: Item[];
  priceHistory: PriceChange[];
  restocks: Restock[];
} {
  let data: { app?: unknown; items?: unknown; priceHistory?: unknown; restocks?: unknown };
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Not valid JSON");
  }
  if (!data || data.app !== "counter-mitra" || !Array.isArray(data.items)) {
    throw new Error("Not a Counter Mitra export file");
  }
  const priceHistory = Array.isArray(data.priceHistory)
    ? data.priceHistory.map(validatePriceChange)
    : [];
  // Backups from before prices were marked: work it out the same way an upgrade does.
  const estimates = new Map(SEED_ITEMS.map((s) => [s.name, s.pricePerUnit]));
  const items = data.items.map(validateItem).map((item) =>
    item.confirmed !== undefined ? item : { ...item, confirmed: isOwnerPrice(item, priceHistory, (n) => estimates.get(n)) });
  const restocks = Array.isArray(data.restocks) ? data.restocks.map(validateRestock) : [];
  return { items, priceHistory, restocks };
}

export function priceChangeEntry(
  item: Item,
  newPrice: number,
  source: PriceChange["source"],
  now = Date.now(),
): PriceChange {
  return {
    itemId: item.id as number,
    oldPrice: item.pricePerUnit,
    newPrice,
    changedAt: now,
    source,
  };
}

// ---------- DB operations (owner-only; helpers never call these) ----------

export async function updatePrice(
  itemId: number,
  newPrice: number,
  source: PriceChange["source"],
): Promise<void> {
  if (!validPrice(newPrice)) throw new Error("Invalid price");
  const now = Date.now();
  await db.transaction("rw", db.items, db.priceHistory, async () => {
    const item = await db.items.get(itemId);
    if (!item) return;
    if (item.pricePerUnit === newPrice) {
      // Same price, no history noise. Saying it still makes it the owner's.
      if (item.confirmed === false) await db.items.update(itemId, { confirmed: true });
      return;
    }
    await db.priceHistory.add(priceChangeEntry(item, newPrice, source, now));
    await db.items.update(itemId, { pricePerUnit: newPrice, confirmed: true, updatedAt: now });
  });
}

/** The owner accepts these prices as they are. Prices do not change. */
export async function acceptPrices(ids: number[]): Promise<number> {
  return db.transaction("rw", db.items, async () => {
    let accepted = 0;
    for (const id of ids) {
      const item = await db.items.get(id);
      if (item?.confirmed !== false) continue;
      await db.items.update(id, { confirmed: true });
      accepted++;
    }
    return accepted;
  });
}

export async function addItem(data: {
  name: string;
  aliases: string[];
  baseUnit: BaseUnit;
  pricePerUnit: number;
  variantGroup?: string | null;
}, source: PriceChange["source"] = "owner-typed"): Promise<number> {
  if (!validPrice(data.pricePerUnit)) throw new Error("Invalid price");
  const now = Date.now();
  return db.transaction("rw", db.items, db.priceHistory, async () => {
    const id = (await db.items.add({
      ...data,
      variantGroup: data.variantGroup ?? null,
      confirmed: true,
      createdAt: now,
      updatedAt: now,
    })) as number;
    await db.priceHistory.add({
      itemId: id, oldPrice: null, newPrice: data.pricePerUnit, changedAt: now, source,
    });
    return id;
  });
}

export async function editItem(
  id: number,
  patch: Partial<Pick<Item, "name" | "aliases" | "baseUnit" | "pricePerUnit" | "variantGroup">>,
): Promise<void> {
  if (patch.pricePerUnit != null && !validPrice(patch.pricePerUnit)) throw new Error("Invalid price");
  const now = Date.now();
  await db.transaction("rw", db.items, db.priceHistory, async () => {
    const item = await db.items.get(id);
    if (!item) return;
    if (patch.pricePerUnit != null && patch.pricePerUnit !== item.pricePerUnit) {
      await db.priceHistory.add(priceChangeEntry(item, patch.pricePerUnit, "owner-typed", now));
    }
    await db.items.update(id, { ...patch, ...(patch.pricePerUnit != null ? { confirmed: true } : {}), updatedAt: now });
  });
}

export async function deleteItem(id: number): Promise<void> {
  await db.items.delete(id);
}

export async function addAlias(itemId: number, alias: string): Promise<void> {
  const item = await db.items.get(itemId);
  if (!item) return;
  const a = alias.trim();
  if (!a || item.aliases.includes(a)) return;
  await db.items.update(itemId, { aliases: [...item.aliases, a], updatedAt: Date.now() });
}

export async function addMissingAsItem(
  missingId: number,
  data: { name: string; baseUnit: BaseUnit; pricePerUnit: number; extraAliases: string[] },
): Promise<void> {
  const missing = await db.missing.get(missingId);
  const aliases = [...data.extraAliases];
  if (missing) aliases.push(missing.lastRawTranscript, missing.normalizedQuery);
  await addItem({
    name: data.name,
    aliases: [...new Set(aliases.map((a) => a.trim()).filter(Boolean))],
    baseUnit: data.baseUnit,
    pricePerUnit: data.pricePerUnit,
  });
  await db.missing.delete(missingId);
}

export async function addMissingAsAlias(missingId: number, itemId: number): Promise<void> {
  const missing = await db.missing.get(missingId);
  if (missing) {
    await addAlias(itemId, missing.normalizedQuery);
    if (missing.lastRawTranscript !== missing.normalizedQuery) {
      await addAlias(itemId, missing.lastRawTranscript);
    }
  }
  await db.missing.delete(missingId);
}

export async function loadExport(): Promise<ExportBundle> {
  const [items, priceHistory, restocks] = await Promise.all([
    db.items.toArray(),
    db.priceHistory.toArray(),
    db.restocks.toArray(),
  ]);
  return serializeExport(items, priceHistory, Date.now(), restocks);
}

export async function importBundle(
  bundle: { items: Item[]; priceHistory: PriceChange[]; restocks?: Restock[] },
  mode: "replace" | "merge",
): Promise<{ added: number; updated: number }> {
  let added = 0;
  let updated = 0;
  const now = Date.now();
  await db.transaction("rw", db.items, db.priceHistory, db.restocks, async () => {
    const restoredIds = new Map<number, number>();
    if (mode === "replace") {
      await db.items.clear();
      await db.priceHistory.clear();
      await db.restocks.clear();
    }
    for (const incoming of bundle.items) {
      const existing =
        mode === "merge"
          ? await db.items.where("name").equals(incoming.name).first()
          : undefined;
      if (existing?.id != null) {
        if (incoming.id != null) restoredIds.set(incoming.id, existing.id);
        if (existing.pricePerUnit !== incoming.pricePerUnit) {
          await db.priceHistory.add(
            priceChangeEntry(existing, incoming.pricePerUnit, "import", now),
          );
        }
        await db.items.update(existing.id, {
          aliases: [...new Set([...existing.aliases, ...incoming.aliases])],
          baseUnit: incoming.baseUnit,
          pricePerUnit: incoming.pricePerUnit,
          variantGroup: incoming.variantGroup ?? null,
          confirmed: incoming.confirmed ?? true,
          updatedAt: now,
        });
        updated++;
      } else {
        const { id: _drop, ...rest } = incoming;
        void _drop;
        const id = (await db.items.add({ ...rest, createdAt: now, updatedAt: now })) as number;
        if (incoming.id != null) restoredIds.set(incoming.id, id);
        if (mode !== "replace" || bundle.priceHistory.length === 0) {
          await db.priceHistory.add({
            itemId: id, oldPrice: null, newPrice: incoming.pricePerUnit, changedAt: now, source: "import",
          });
        }
        added++;
      }
    }
    // A replace restore can preserve the original audit history because every
    // exported item id has an unambiguous new local id. Merge intentionally keeps
    // only locally generated change entries to avoid duplicating old events.
    if (mode === "replace" && bundle.priceHistory.length) {
      const restored = bundle.priceHistory.flatMap((entry) => {
        const itemId = restoredIds.get(entry.itemId);
        return itemId == null ? [] : [{ ...entry, itemId }];
      });
      if (restored.length) await db.priceHistory.bulkAdd(restored);
    }
    // Stock notes come along either way, but never twice.
    const have = new Set((await db.restocks.toArray()).map((r) => `${r.itemName}|${r.at}|${r.quantity}`));
    const notes = (bundle.restocks ?? []).filter((r) => !have.has(`${r.itemName}|${r.at}|${r.quantity}`));
    if (notes.length) await db.restocks.bulkAdd(notes.map(({ id: _old, ...r }) => ({ ...r, itemId: restoredIds.get(r.itemId) ?? -1 })));
  });
  return { added, updated };
}
