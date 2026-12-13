import { db } from "../../db/db";
import type { Item, PriceChange, Restock } from "../../db/types";
import { priceChangeEntry } from "../ownerData";
import { queueItemUpsert } from "../../sync/catalogueSync";
import type { Note } from "./understand";

const DAY = 24 * 3600_000;

/** What was saved, so it can be shown and taken back. */
export interface Saved {
  itemId: number;
  name: string;
  item: Item;
  oldPrice?: number;
  newPrice?: number;
  stock?: number;
  cost?: number;
  daysAgo: number;
  undo: { updatedAt: number; historyId?: number; restockId?: number };
}

/** Write everything down together, or nothing. */
export async function saveNotes(notes: Note[], said: string, now = Date.now()): Promise<Saved[]> {
  const saved = await db.transaction("rw", db.items, db.priceHistory, db.restocks, async () => {
    const out: Saved[] = [];
    for (const n of notes) {
      const item = await db.items.get(n.item.id as number);
      if (!item) continue;
      const saved: Saved = { itemId: item.id as number, name: item.name, item, stock: n.stock, cost: n.cost, daysAgo: n.daysAgo, undo: { updatedAt: item.updatedAt } };
      if (n.price !== undefined) {
        saved.oldPrice = item.pricePerUnit;
        saved.newPrice = n.price;
        if (n.price !== item.pricePerUnit) {
          saved.undo.historyId = (await db.priceHistory.add(priceChangeEntry(item, n.price, "owner-voice", now))) as number;
          await db.items.update(item.id as number, { pricePerUnit: n.price, updatedAt: now });
        }
      }
      if (n.stock !== undefined) {
        saved.undo.restockId = (await db.restocks.add({
          itemId: item.id as number, itemName: item.name, quantity: n.stock, baseUnit: item.baseUnit, cost: n.cost ?? null,
          priceThen: n.price ?? item.pricePerUnit, at: now - n.daysAgo * DAY, notedAt: now, said,
        })) as number;
      }
      out.push(saved);
    }
    return out;
  });
  for (const row of saved) if (row.undo.historyId !== undefined) await queueItemUpsert(row.itemId);
  return saved;
}

export async function undoNotes(saved: Saved[]): Promise<void> {
  await db.transaction("rw", db.items, db.priceHistory, db.restocks, async () => {
    for (const s of [...saved].reverse()) {
      if (s.undo.restockId !== undefined) await db.restocks.delete(s.undo.restockId);
      if (s.undo.historyId !== undefined) {
        await db.priceHistory.delete(s.undo.historyId);
        await db.items.update(s.itemId, { pricePerUnit: s.oldPrice, updatedAt: s.undo.updatedAt });
      }
    }
  });
  for (const row of saved) if (row.undo.historyId !== undefined) await queueItemUpsert(row.itemId);
}

export interface LastRestock {
  at: number;
  /** Null when it was worked out from a price change, not told. */
  quantity: number | null;
}

/**
 * When an item last came in. If the owner did not say, the last time they changed
 * the price is the best sign: prices change when new stock is bought.
 */
export function lastRestock(itemId: number, restocks: Restock[], changes: PriceChange[]): LastRestock | null {
  const told = restocks.filter((r) => r.itemId === itemId).sort((a, b) => b.at - a.at)[0];
  const priced = changes.filter((c) => c.itemId === itemId && c.oldPrice !== null && c.source !== "seed" && c.source !== "import").sort((a, b) => b.changedAt - a.changedAt)[0];
  // A price set on the same day as a told restock is that same restock.
  if (told && (!priced || priced.changedAt <= told.at + DAY)) return { at: told.at, quantity: told.quantity };
  return priced ? { at: priced.changedAt, quantity: null } : null;
}

export interface MonthTotal { itemId: number; name: string; unit: string; thisMonth: number; lastMonth: number; times: number }

/** How much of each item came in this calendar month, and in the one before. */
export function byMonth(restocks: Restock[], now: number): MonthTotal[] {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), before = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
  const totals = new Map<string, MonthTotal>();
  for (const r of restocks) {
    if (r.at < before || r.at > now) continue;
    const t = totals.get(r.itemName) ?? { itemId: r.itemId, name: r.itemName, unit: r.baseUnit, thisMonth: 0, lastMonth: 0, times: 0 };
    if (r.at >= start) { t.thisMonth += r.quantity; t.times++; } else t.lastMonth += r.quantity;
    totals.set(r.itemName, t);
  }
  return [...totals.values()].sort((a, b) => b.thisMonth - a.thisMonth || b.lastMonth - a.lastMonth);
}

export async function stockFacts(): Promise<{ restocks: Restock[]; changes: PriceChange[] }> {
  const [restocks, changes] = await Promise.all([db.restocks.toArray(), db.priceHistory.toArray()]);
  return { restocks, changes };
}
