import Dexie, { type Table } from "dexie";
import type {
  Item,
  LabClip,
  LookupLog,
  MandiBaseline,
  MandiMarketPrice,
  MandiPrice,
  MandiPricePoint,
  MissingItem,
  OwnerAssistantEvent,
  PriceChange,
  Restock,
  Settings,
} from "./types";
import { isOwnerPrice } from "./confirmed";
import { SEED_ITEMS } from "./seed";

/**
 * One local database per phone. No login, no sync.
 * Persistence is requested separately (see requestPersistentStorage) so prices
 * survive reboots and are not evicted under storage pressure.
 */
export class CounterMitraDB extends Dexie {
  items!: Table<Item, number>;
  priceHistory!: Table<PriceChange, number>;
  restocks!: Table<Restock, number>;
  lookups!: Table<LookupLog, number>;
  missing!: Table<MissingItem, number>;
  labClips!: Table<LabClip, number>;
  settings!: Table<Settings, string>;
  mandiPrices!: Table<MandiPrice, string>;
  mandiBaselines!: Table<MandiBaseline, number>;
  mandiMarketPrices!: Table<MandiMarketPrice, [string, string]>;
  mandiPriceHistory!: Table<MandiPricePoint, number>;
  ownerAssistantEvents!: Table<OwnerAssistantEvent, number>;

  constructor(name = "counter-mitra") {
    super(name);
    this.version(1).stores({
      // Indexes only — Dexie stores the whole object regardless.
      items: "++id, name, variantGroup, updatedAt",
      priceHistory: "++id, itemId, changedAt",
      lookups: "++id, at, outcome",
      missing: "++id, &normalizedQuery, count, lastSeen",
      labClips: "++id, recordedAt, judged",
      settings: "id",
    });
    // v2 adds the mandi price-nudge tables. Existing data is untouched; Dexie
    // just creates the new object stores.
    this.version(2).stores({
      mandiPrices: "commodity, fetchedAt",
      mandiBaselines: "itemId, commodity, anchoredAt",
    });
    // v3 adds the per-market cache + the accumulated daily history that the three
    // owner features (bargaining number, cheapest mandi, good-time-to-buy) read.
    // Additive; existing stores and data are untouched.
    this.version(3).stores({
      // One latest row per (commodity, market) — compound unique primary key.
      mandiMarketPrices: "&[commodity+market], commodity, fetchedAt",
      // Append-only daily series; one row per (commodity, date) — deduped on write.
      mandiPriceHistory: "++id, [commodity+date], commodity, fetchedAt",
    });
    this.version(4).stores({
      ownerAssistantEvents: "++id, at, tool, status, source",
    });
    // v5 adds the owner's notes of stock coming in.
    this.version(5).stores({ restocks: "++id, itemId, at" });
    // v6 marks which prices are still starter estimates. No index changes.
    // Prices the owner set stay confirmed; nothing is deleted or repriced.
    this.version(6).stores({}).upgrade(async (tx) => {
      const history = await tx.table<PriceChange, number>("priceHistory").toArray();
      const estimates = new Map(SEED_ITEMS.map((s) => [s.name, s.pricePerUnit]));
      let count = 0;
      await tx.table<Item, number>("items").toCollection().modify((item) => {
        item.confirmed = isOwnerPrice(item, history, (name) => estimates.get(name));
        count++;
      });
      // A phone that is already set up never gets the starter list back on its own.
      const settings = tx.table<Settings, string>("settings");
      const s = await settings.get("singleton");
      if (count > 0 || s?.ownerPinHash) {
        await settings.put({ ...DEFAULT_SETTINGS, ...s, listStartedAt: s?.listStartedAt ?? Date.now() });
      }
    });
  }
}

export const db = new CounterMitraDB();

export const DEFAULT_SETTINGS: Settings = {
  id: "singleton",
  ownerPinHash: null,
  ownerPinSalt: null,
  langPackId: "generic-indic-en",
  recognitionAdapter: "sarvam",
  confidenceThreshold: 0.62,
  ownerLockMs: 5 * 60 * 1000,
  replyLanguage: "auto",
  ownerDemoMode: false,
  schemaVersion: 1,
};

export async function getSettings(): Promise<Settings> {
  const existing = await db.settings.get("singleton");
  if (existing) return existing;
  await db.settings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

/**
 * Ask the browser to make storage persistent so IndexedDB isn't evicted.
 * Returns the resulting persisted state (true if durable).
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!("storage" in navigator) || !navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
