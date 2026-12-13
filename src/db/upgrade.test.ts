import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db, getSettings } from "./db";
import { reseedItems, seedIfEmpty, SEED_ITEMS } from "./seed";
import { acceptPrices, deleteItem, editItem, importBundle, parseImport, updatePrice } from "../owner/ownerData";
import { saveNotes, undoNotes } from "../owner/notes/store";

// A phone already in use: the database exactly as app version 5 left it.
// These stores are copied from db.ts versions 1–5 and must never change.
async function makeVersion5Phone(fill: (old: Dexie) => Promise<void>): Promise<void> {
  const old = new Dexie("counter-mitra");
  old.version(1).stores({
    items: "++id, name, variantGroup, updatedAt",
    priceHistory: "++id, itemId, changedAt",
    lookups: "++id, at, outcome",
    missing: "++id, &normalizedQuery, count, lastSeen",
    labClips: "++id, recordedAt, judged",
    settings: "id",
  });
  old.version(2).stores({ mandiPrices: "commodity, fetchedAt", mandiBaselines: "itemId, commodity, anchoredAt" });
  old.version(3).stores({
    mandiMarketPrices: "&[commodity+market], commodity, fetchedAt",
    mandiPriceHistory: "++id, [commodity+date], commodity, fetchedAt",
  });
  old.version(4).stores({ ownerAssistantEvents: "++id, at, tool, status, source" });
  old.version(5).stores({ restocks: "++id, itemId, at" });
  await old.open();
  expect(old.verno).toBe(5);
  await fill(old);
  old.close();
}

const T0 = 1_700_000_000_000;
const seed = (name: string) => SEED_ITEMS.find((s) => s.name === name)!;
const item = (name: string, price: number, extra: object = {}) => ({
  name, aliases: [], baseUnit: "kg", pricePerUnit: price, variantGroup: null, createdAt: T0, updatedAt: T0, ...extra,
});

beforeEach(async () => {
  db.close();
  await Dexie.delete("counter-mitra");
});
afterEach(() => db.close());

describe("upgrading a phone that already has prices (v5 -> v6)", () => {
  beforeEach(async () => {
    await makeVersion5Phone(async (old) => {
      // 1 Sugar: starter estimate, never touched.
      await old.table("items").add({ ...item("Sugar", seed("Sugar").pricePerUnit), id: 1 });
      await old.table("priceHistory").add({ itemId: 1, oldPrice: null, newPrice: seed("Sugar").pricePerUnit, changedAt: T0, source: "seed" });
      // 2 Onion: starter estimate the owner changed.
      await old.table("items").add({ ...item("Onion", 55), id: 2 });
      await old.table("priceHistory").bulkAdd([
        { itemId: 2, oldPrice: null, newPrice: seed("Onion").pricePerUnit, changedAt: T0, source: "seed" },
        { itemId: 2, oldPrice: seed("Onion").pricePerUnit, newPrice: 55, changedAt: T0 + 1, source: "owner-voice" },
      ]);
      // 3 Toor dal: the owner said the same price again. History says owner, so it is theirs.
      await old.table("items").add({ ...item("Toor dal", seed("Toor dal").pricePerUnit), id: 3 });
      await old.table("priceHistory").bulkAdd([
        { itemId: 3, oldPrice: null, newPrice: 140, changedAt: T0, source: "seed" },
        { itemId: 3, oldPrice: 140, newPrice: seed("Toor dal").pricePerUnit, changedAt: T0 + 1, source: "owner-typed" },
      ]);
      // 4 An item the owner added.
      await old.table("items").add({ ...item("Jaggery powder", 88), id: 4 });
      await old.table("priceHistory").add({ itemId: 4, oldPrice: null, newPrice: 88, changedAt: T0, source: "owner-typed" });
      // 5 Older seed: no history at all, price matches the list -> still an estimate.
      await old.table("items").add({ ...item("Sona Masoori regular", seed("Sona Masoori regular").pricePerUnit), id: 5 });
      // 6 No history, price differs from the list -> the owner's.
      await old.table("items").add({ ...item("Sona Masoori old", 95), id: 6 });
      // Everything else on the phone.
      await old.table("settings").put({ id: "singleton", ownerPinHash: "pin-hash", langPackId: "kn", schemaVersion: 1 });
      await old.table("restocks").add({ itemId: 2, itemName: "Onion", quantity: 20, baseUnit: "kg", cost: 900, priceThen: 55, at: T0, notedAt: T0, said: "onion 20 kilo" });
      await old.table("lookups").add({ at: T0, rawTranscript: "sugar", outcome: "answered" });
      await old.table("missing").add({ normalizedQuery: "hing", count: 2, lastSeen: T0 });
    });
    await db.open();
  });

  it("opens at version 6 and keeps every row", async () => {
    expect(db.verno).toBe(6);
    expect(await db.items.count()).toBe(6);
    expect(await db.priceHistory.count()).toBe(6);
    expect(await db.restocks.count()).toBe(1);
    expect(await db.lookups.count()).toBe(1);
    expect(await db.missing.count()).toBe(1);
    const s = await getSettings();
    expect(s.ownerPinHash).toBe("pin-hash");
    expect(s.langPackId).toBe("kn");
  });

  it("keeps every price exactly as it was", async () => {
    const prices = Object.fromEntries((await db.items.toArray()).map((i) => [i.name, i.pricePerUnit]));
    expect(prices).toEqual({
      Sugar: seed("Sugar").pricePerUnit, Onion: 55, "Toor dal": seed("Toor dal").pricePerUnit,
      "Jaggery powder": 88, "Sona Masoori regular": seed("Sona Masoori regular").pricePerUnit, "Sona Masoori old": 95,
    });
  });

  it("marks only untouched estimates as not checked; the owner's prices stay confirmed", async () => {
    const confirmed = Object.fromEntries((await db.items.toArray()).map((i) => [i.name, i.confirmed]));
    expect(confirmed).toEqual({
      Sugar: false, Onion: true, "Toor dal": true, "Jaggery powder": true, "Sona Masoori regular": false, "Sona Masoori old": true,
    });
  });

  it("never brings the starter list back after the owner empties it", async () => {
    expect((await getSettings()).listStartedAt).toBeGreaterThan(0);
    for (const i of await db.items.toArray()) await deleteItem(i.id as number);
    expect(await seedIfEmpty()).toBe(0);
    expect(await db.items.count()).toBe(0);
  });
});

describe("a phone with only a PIN and no items, upgraded", () => {
  it("does not get estimates on its own", async () => {
    await makeVersion5Phone(async (old) => {
      await old.table("settings").put({ id: "singleton", ownerPinHash: "pin-hash", langPackId: "en", schemaVersion: 1 });
    });
    await db.open();
    expect(await seedIfEmpty()).toBe(0);
    expect(await db.items.count()).toBe(0);
  });
});

describe("a new phone", () => {
  beforeEach(async () => { await db.open(); });

  it("gets the starter list once, all marked not checked", async () => {
    expect(await seedIfEmpty(T0)).toBe(SEED_ITEMS.length);
    const all = await db.items.toArray();
    expect(all.every((i) => i.confirmed === false)).toBe(true);
    await db.items.clear();
    expect(await seedIfEmpty()).toBe(0);
  });

  it("the owner can still ask for the starter list on purpose", async () => {
    await seedIfEmpty(T0);
    await db.items.clear();
    expect(await reseedItems()).toBe(SEED_ITEMS.length);
  });

  it("setting a price, saying the same price, or accepting confirms it; nothing else does", async () => {
    await seedIfEmpty(T0);
    const get = (n: string) => db.items.where("name").equals(n).first().then((i) => i!);
    const sugar = await get("Sugar");
    const onion = await get("Onion");
    const rice = await get("Sona Masoori old");
    const dal = await get("Toor dal");

    await editItem(dal.id as number, { name: "Toor dal" });
    expect((await get("Toor dal")).confirmed).toBe(false); // a rename is not a price

    await updatePrice(sugar.id as number, sugar.pricePerUnit, "owner-voice");
    expect((await get("Sugar")).confirmed).toBe(true);
    expect(await db.priceHistory.where("itemId").equals(sugar.id as number).count()).toBe(1); // no noise

    await updatePrice(onion.id as number, 52, "owner-typed");
    expect(await get("Onion")).toMatchObject({ pricePerUnit: 52, confirmed: true });

    expect(await acceptPrices([rice.id as number, sugar.id as number])).toBe(1);
    expect(await get("Sona Masoori old")).toMatchObject({ pricePerUnit: rice.pricePerUnit, confirmed: true });
  });

  it("a voice note confirms a price, and undo puts the mark back", async () => {
    await seedIfEmpty(T0);
    const sugar = (await db.items.where("name").equals("Sugar").first())!;
    const saved = await saveNotes([{ item: sugar, price: 50, daysAgo: 0 } as never], "sugar 50");
    expect((await db.items.get(sugar.id as number))!).toMatchObject({ pricePerUnit: 50, confirmed: true });
    await undoNotes(saved);
    expect((await db.items.get(sugar.id as number))!).toMatchObject({ pricePerUnit: sugar.pricePerUnit, confirmed: false });
  });

  it("restoring a backup keeps each price's mark; an old backup is worked out", async () => {
    const backup = JSON.stringify({
      app: "counter-mitra", version: 1, exportedAt: T0,
      items: [
        { ...item("Sugar", seed("Sugar").pricePerUnit), id: 1 },
        { ...item("Onion", 70), id: 2 },
        { ...item("Camphor", seed("Camphor").pricePerUnit), id: 3, confirmed: true },
      ],
      priceHistory: [{ itemId: 1, oldPrice: null, newPrice: seed("Sugar").pricePerUnit, changedAt: T0, source: "seed" }],
    });
    await importBundle(parseImport(backup), "replace");
    const confirmed = Object.fromEntries((await db.items.toArray()).map((i) => [i.name, i.confirmed]));
    expect(confirmed).toEqual({ Sugar: false, Onion: true, Camphor: true });
  });
});
