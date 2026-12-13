import { describe, expect, it } from "vitest";
import type { PriceChange, Restock } from "../../db/types";
import { parseImport, serializeExport } from "../ownerData";
import { byMonth, lastRestock } from "./store";

const at = (d: string) => new Date(`${d}T10:00:00`).getTime();
const stock = (itemId: number, quantity: number, day: string): Restock => ({ itemId, itemName: `item ${itemId}`, quantity, baseUnit: "kg", cost: null, priceThen: 48, at: at(day), notedAt: at(day), said: "" });
const price = (itemId: number, day: string, source: PriceChange["source"] = "owner-voice", oldPrice: number | null = 40): PriceChange => ({ itemId, oldPrice, newPrice: 48, changedAt: at(day), source });

describe("when an item last came in", () => {
  it("is what the owner said", () => expect(lastRestock(1, [stock(1, 50, "2026-12-01"), stock(1, 20, "2026-12-09")], [])).toEqual({ at: at("2026-12-09"), quantity: 20 }));
  it("is worked out from a later price change", () => expect(lastRestock(1, [stock(1, 50, "2026-12-01")], [price(1, "2026-12-10")])).toEqual({ at: at("2026-12-10"), quantity: null }));
  it("counts a price set with the stock as the same restock", () => expect(lastRestock(1, [stock(1, 50, "2026-12-10")], [price(1, "2026-12-10")])?.quantity).toBe(50));
  it("ignores the starting list, imports and other items", () => expect(lastRestock(1, [stock(2, 5, "2026-12-01")], [price(1, "2026-12-01", "seed", null), price(1, "2026-12-02", "import"), price(2, "2026-12-03")])).toBeNull());
});

it("adds up by calendar month", () => {
  const rows = [stock(1, 50, "2026-11-30"), stock(1, 20, "2026-12-01"), stock(1, 30, "2026-12-12"), stock(2, 5, "2026-11-02"), stock(1, 99, "2026-10-31")];
  expect(byMonth(rows, at("2026-12-13")).map((t) => [t.name, t.thisMonth, t.lastMonth])).toEqual([["item 1", 50, 50], ["item 2", 0, 5]]);
});

it("keeps stock notes in the backup", () => {
  const rows = [stock(1, 50, "2026-12-01")];
  expect(parseImport(JSON.stringify(serializeExport([], [], 1, rows))).restocks).toEqual(rows);
  expect(() => parseImport(JSON.stringify(serializeExport([], [], 1, [{ ...rows[0], quantity: -1 }])))).toThrow(/quantity/);
});
