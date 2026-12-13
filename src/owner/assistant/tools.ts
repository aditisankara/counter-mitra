import { db, getSettings } from "../../db/db";
import type { BaseUnit, Item, MandiMarketPrice } from "../../db/types";
import { universalPack } from "../../lang";
import { COMMODITY_BY_ITEM, commodityForItem } from "../../mandi/commodities";
import {
  getBuyTiming,
  getNudges,
  maybeRefreshMandi,
  seedMandiHistoryIfEmpty,
} from "../../mandi/mandiData";
import { buildMatchIndex, matchItem, toBaseQuantity } from "../../parser";
import type { CanonicalUnit } from "../../lang/types";
import { describeSeries, type NumericPoint } from "./analytics";
import { demoShopSeries } from "./demoData";
import type {
  OwnerToolCall,
  OwnerToolResult,
  PendingOwnerMutation,
} from "./types";

const DAY = 24 * 60 * 60 * 1000;
const MAX_CACHE_AGE = 7 * DAY;
const VALID_UNITS = new Set<CanonicalUnit>(["kg", "g", "litre", "ml", "piece", "dozen", "bunch"]);

/** Use one refresh cohort, so a live comparison cannot mix in stale markets. */
export function freshestMarketRows(rows: MandiMarketPrice[]): MandiMarketPrice[] {
  if (!rows.length) return [];
  const freshestFetch = Math.max(...rows.map((row) => row.fetchedAt));
  return rows.filter((row) => row.fetchedAt === freshestFetch);
}

function textArg(args: Record<string, unknown>, key: string): string {
  return typeof args[key] === "string" ? String(args[key]).trim() : "";
}

function numberArg(args: Record<string, unknown>, key: string, fallback: number): number {
  const value = Number(args[key]);
  return Number.isFinite(value) ? value : fallback;
}

function dateKey(epoch: number): string {
  const date = new Date(epoch);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function resolveOwnerDate(value: string, now = new Date()): { start: number; end: number; label: string } | null {
  const normalized = value.trim().toLowerCase();
  const date = new Date(now);
  if (normalized === "today" || normalized === "aaj" || normalized === "ಇಂದು") {
    // keep today's date
  } else if (normalized === "yesterday" || normalized === "kal" || normalized === "ninne" || normalized === "ನಿನ್ನೆ") {
    date.setDate(date.getDate() - 1);
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    const parsed = new Date(`${normalized}T12:00:00`);
    if (Number.isNaN(parsed.getTime())) return null;
    date.setFullYear(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  } else {
    return null;
  }
  date.setHours(0, 0, 0, 0);
  const start = date.getTime();
  return { start, end: start + DAY - 1, label: dateKey(start) };
}

function resolveItem(query: string, items: Item[]): { item: Item | null; candidates: string[] } {
  const lower = query.toLocaleLowerCase();
  // The full name wins over names it contains: "Kala chana" also has "chana" in it.
  const exact = items.find((item) => item.name.toLocaleLowerCase() === lower.trim());
  if (exact) return { item: exact, candidates: [] };
  const contained = items.filter((item) => [item.name, ...item.aliases].some((term) => term.length >= 3 && lower.includes(term.toLocaleLowerCase())));
  if (contained.length === 1) return { item: contained[0], candidates: [] };
  if (contained.length > 1) return { item: null, candidates: contained.map((item) => item.name) };
  const usefulTokens = lower.split(/[^\p{L}\p{N}]+/u).filter((token) => token.length >= 3 && !["how", "much", "today", "yesterday", "apmc", "mandi", "price", "rate", "sold", "being", "what", "available", "catalogue"].includes(token));
  const categoryMatches = items.filter((item) => usefulTokens.some((token) => [item.name, ...item.aliases].some((term) => term.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).includes(token))));
  if (categoryMatches.length === 1) return { item: categoryMatches[0], candidates: [] };
  if (categoryMatches.length > 1) return { item: null, candidates: categoryMatches.map((item) => item.name) };
  const index = buildMatchIndex(items, universalPack());
  const match = matchItem(query, index, 0.5);
  if (match.multiple) return { item: null, candidates: match.candidates.map((candidate) => candidate.name) };
  // Similar spelling only: name it as a question instead of answering for it.
  if (match.best && !match.certain) return { item: null, candidates: [match.best.name] };
  const item = match.best ? items.find((candidate) => candidate.id === match.best?.id) ?? null : null;
  return { item, candidates: [] };
}

function fail(message: string, data: Record<string, unknown> = {}): OwnerToolResult {
  return { ok: false, source: "none", sourceDate: null, data, error: message };
}

function normalizeUnit(value: string): CanonicalUnit | null {
  const aliases: Record<string, CanonicalUnit> = {
    kilogram: "kg", kilograms: "kg", gram: "g", grams: "g",
    l: "litre", liter: "litre", liters: "litre", litres: "litre",
    millilitre: "ml", millilitres: "ml", milliliter: "ml", milliliters: "ml",
    pieces: "piece", pcs: "piece", bunches: "bunch",
  };
  const normalized = value.toLowerCase().trim();
  const unit = aliases[normalized] ?? normalized;
  return VALID_UNITS.has(unit as CanonicalUnit) ? unit as CanonicalUnit : null;
}

function baseUnitFor(unit: CanonicalUnit): BaseUnit {
  if (unit === "kg") return "kg";
  if (unit === "g") return "g";
  if (unit === "litre" || unit === "ml") return "litre";
  if (unit === "bunch") return "bunch";
  return "piece";
}

export function normalizeQuotedPrice(
  quotedPrice: number,
  quotedQuantity: number,
  quotedUnit: CanonicalUnit,
  baseUnit: BaseUnit,
): number | null {
  if (!(quotedPrice >= 0) || !(quotedQuantity > 0)) return null;
  const quantity = toBaseQuantity(quotedQuantity, quotedUnit, baseUnit);
  return quantity && quantity > 0 ? quotedPrice / quantity : null;
}

function mutationToken(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `owner-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function shopSeries(item: Item, days: number): Promise<NumericPoint[]> {
  const since = Date.now() - days * DAY;
  const history = await db.priceHistory.where("itemId").equals(item.id as number).sortBy("changedAt");
  const within = history.filter((entry) => entry.changedAt >= since && entry.changedAt <= Date.now());
  const before = [...history].reverse().find((entry) => entry.changedAt < since);
  const firstOld = within[0]?.oldPrice;
  const baseline = before?.newPrice ?? firstOld;
  const points: NumericPoint[] = [];
  if (baseline != null && Number.isFinite(baseline)) {
    points.push({ date: dateKey(since), value: baseline });
  }
  for (const entry of within) {
    if (Number.isFinite(entry.newPrice) && entry.newPrice >= 0) {
      points.push({ date: dateKey(entry.changedAt), value: entry.newPrice });
    }
  }
  // The current catalogue value is the truthful endpoint even if an older
  // imported database missed its final audit row.
  if (Number.isFinite(item.pricePerUnit) && item.pricePerUnit >= 0) {
    points.push({ date: dateKey(Date.now()), value: item.pricePerUnit });
  }
  return points;
}

async function prepareMandi(demoMode: boolean): Promise<void> {
  if (demoMode) await seedMandiHistoryIfEmpty();
  else await maybeRefreshMandi();
}

function dataSource(fetchedAt: number, demoMode: boolean): "live" | "cached" | "demo" | "none" {
  if (demoMode) return "demo";
  const age = Date.now() - fetchedAt;
  if (age <= DAY) return "live";
  if (age <= MAX_CACHE_AGE) return "cached";
  return "none";
}

export async function executeOwnerTool(
  call: OwnerToolCall,
): Promise<{ result: OwnerToolResult; pending?: PendingOwnerMutation }> {
  const [settings, items] = await Promise.all([getSettings(), db.items.toArray()]);
  const demoMode = settings.ownerDemoMode ?? false;
  const query = textArg(call.arguments, "itemQuery") || textArg(call.arguments, "commodityQuery") || textArg(call.arguments, "name");

  if (call.name === "list_apmc_commodities") {
    const commodities = [...new Set(Object.values(COMMODITY_BY_ITEM).map((entry) => entry.key))];
    const catalogueItems = Object.keys(COMMODITY_BY_ITEM);
    return { result: { ok: true, source: "local", sourceDate: null, data: { commodities, catalogueItems, count: commodities.length, note: "Availability in today's feed varies by state, district, and date." } } };
  }

  if (call.name === "list_catalogue") {
    const catalogue = [...items].sort((a, b) => a.name.localeCompare(b.name)).map((item) => ({ name: item.name, pricePerUnit: item.pricePerUnit, baseUnit: item.baseUnit }));
    return { result: { ok: true, source: "local", sourceDate: dateKey(Date.now()), data: { count: catalogue.length, catalogue } } };
  }

  if (call.name === "list_price_alerts") {
    const alerts = await getNudges();
    return { result: { ok: true, source: "local", sourceDate: dateKey(Date.now()), data: { count: alerts.length, alerts } } };
  }

  if (call.name === "propose_mandi_setup") {
    const state = textArg(call.arguments, "state");
    const district = textArg(call.arguments, "district");
    if (!state) return { result: fail("Tell me the state for APMC setup. The district is optional.") };
    const pending: PendingOwnerMutation = { token: mutationToken(), expiresAt: Date.now() + 60_000, kind: "mandi-setup", state, district };
    return { pending, result: { ok: true, source: "local", sourceDate: dateKey(Date.now()), data: { proposal: pending } } };
  }

  if (call.name === "propose_item_add") {
    const duplicate = resolveItem(query, items).item;
    if (duplicate) return { result: fail(`“${duplicate.name}” already exists. Update it instead.`, { duplicateItemId: duplicate.id }) };
    const unit = normalizeUnit(textArg(call.arguments, "quotedUnit"));
    const quotedPrice = numberArg(call.arguments, "quotedPrice", NaN);
    const quotedQuantity = numberArg(call.arguments, "quotedQuantity", 1);
    if (!query || !unit) return { result: fail("I need the item name and a unit such as gram, kg, litre, or piece.") };
    const baseUnit = baseUnitFor(unit);
    const pricePerUnit = normalizeQuotedPrice(quotedPrice, quotedQuantity, unit, baseUnit);
    if (pricePerUnit == null) return { result: fail("I need a valid quantity and price.") };
    const pending: PendingOwnerMutation = {
      token: mutationToken(), expiresAt: Date.now() + 60_000, kind: "item-add",
      name: query, aliases: Array.isArray(call.arguments.aliases) ? call.arguments.aliases.filter((alias): alias is string => typeof alias === "string") : [], baseUnit, pricePerUnit,
      quotedPrice, quotedQuantity, quotedUnit: unit,
    };
    return {
      pending,
      result: { ok: true, source: "local", sourceDate: dateKey(Date.now()), data: { proposal: pending } },
    };
  }

  const resolved = resolveItem(query, items);
  if (!resolved.item) {
    return {
      result: fail(
        resolved.candidates.length ? `Which item did you mean? Closest: ${resolved.candidates.slice(0, 4).join(", ")}.` : `I could not find “${query}” in the catalogue.`,
        { candidates: resolved.candidates },
      ),
    };
  }
  const item = resolved.item;

  if (call.name === "propose_alert_dismiss") {
    const pending: PendingOwnerMutation = { token: mutationToken(), expiresAt: Date.now() + 60_000, kind: "alert-dismiss", itemId: item.id as number, itemName: item.name };
    return { pending, result: { ok: true, source: "local", sourceDate: dateKey(Date.now()), data: { proposal: pending } } };
  }

  if (call.name === "propose_item_rename") {
    const newName = textArg(call.arguments, "newName");
    if (!newName) return { result: fail("Tell me the new item name.") };
    if (items.some((candidate) => candidate.id !== item.id && candidate.name.toLocaleLowerCase() === newName.toLocaleLowerCase())) return { result: fail(`“${newName}” already exists in the catalogue.`) };
    const pending: PendingOwnerMutation = { token: mutationToken(), expiresAt: Date.now() + 60_000, kind: "item-rename", itemId: item.id as number, oldName: item.name, newName };
    return { pending, result: { ok: true, source: "local", sourceDate: dateKey(Date.now()), data: { proposal: pending } } };
  }

  if (call.name === "propose_alias_add") {
    const alias = textArg(call.arguments, "alias");
    if (!alias) return { result: fail("Tell me the alias to add.") };
    if ([item.name, ...item.aliases].some((term) => term.toLocaleLowerCase() === alias.toLocaleLowerCase())) return { result: fail(`“${alias}” is already known for ${item.name}.`) };
    const pending: PendingOwnerMutation = { token: mutationToken(), expiresAt: Date.now() + 60_000, kind: "alias-add", itemId: item.id as number, itemName: item.name, alias };
    return { pending, result: { ok: true, source: "local", sourceDate: dateKey(Date.now()), data: { proposal: pending } } };
  }

  if (call.name === "propose_item_delete") {
    const pending: PendingOwnerMutation = { token: mutationToken(), expiresAt: Date.now() + 60_000, kind: "item-delete", itemId: item.id as number, itemName: item.name };
    return { pending, result: { ok: true, source: "local", sourceDate: dateKey(Date.now()), data: { proposal: pending, destructive: true } } };
  }

  if (call.name === "propose_price_update") {
    const unit = normalizeUnit(textArg(call.arguments, "quotedUnit") || item.baseUnit);
    const quotedPrice = numberArg(call.arguments, "quotedPrice", NaN);
    const quotedQuantity = numberArg(call.arguments, "quotedQuantity", 1);
    if (!unit) return { result: fail("I could not understand the quoted unit.") };
    const newPrice = normalizeQuotedPrice(quotedPrice, quotedQuantity, unit, item.baseUnit);
    if (newPrice == null) return { result: fail("I need a valid quantity and price.") };
    const pending: PendingOwnerMutation = {
      token: mutationToken(), expiresAt: Date.now() + 60_000, kind: "price-update",
      itemId: item.id as number, itemName: item.name, baseUnit: item.baseUnit,
      oldPrice: item.pricePerUnit, newPrice, quotedPrice, quotedQuantity, quotedUnit: unit,
    };
    return { pending, result: { ok: true, source: "local", sourceDate: dateKey(Date.now()), data: { proposal: pending } } };
  }

  if (call.name === "get_shop_price_at_date") {
    const target = resolveOwnerDate(textArg(call.arguments, "date") || "today");
    if (!target) return { result: fail("Use today, yesterday, or a date in YYYY-MM-DD format.") };
    if (demoMode) {
      const demo = demoShopSeries([item.name, ...item.aliases].join(" "));
      const matching = demo?.filter((entry) => entry.date <= target.label) ?? [];
      const point = matching[matching.length - 1];
      if (point) return { result: { ok: true, source: "demo", sourceDate: point.date, data: { item: item.name, price: point.value, unit: item.baseUnit, date: target.label, meaning: "listed shop price" } } };
    }
    const history = await db.priceHistory.where("itemId").equals(item.id as number).sortBy("changedAt");
    const pastEntries = history.filter((entry) => entry.changedAt <= target.end);
    const past = pastEntries[pastEntries.length - 1];
    const future = history.find((entry) => entry.changedAt > target.end);
    const price = past?.newPrice ?? future?.oldPrice ?? (item.createdAt <= target.end ? item.pricePerUnit : null);
    if (price == null) return { result: fail(`There is not enough history to reconstruct ${item.name}'s listed price on ${target.label}.`) };
    return { result: { ok: true, source: "local", sourceDate: target.label, data: { item: item.name, price, unit: item.baseUnit, date: target.label, meaning: "listed shop price" } } };
  }

  if (call.name === "analyze_shop_price_history") {
    const days = Math.max(1, Math.min(365, numberArg(call.arguments, "periodDays", 30)));
    let points = await shopSeries(item, days);
    if (demoMode) points = demoShopSeries([item.name, ...item.aliases].join(" ")) ?? points;
    const stats = describeSeries(points);
    if (!stats || stats.observations < 2) return { result: fail(`There is not enough shop-price history for ${item.name}. I need at least two dated prices to describe a change.`, { observations: stats?.observations ?? 0 }) };
    return { result: { ok: true, source: demoMode ? "demo" : "local", sourceDate: stats.latestDate, data: { item: item.name, unit: item.baseUnit, periodDays: days, stats, points } } };
  }

  const mapping = commodityForItem(item.name);
  if (!mapping) return { result: fail(`${item.name} is not available in the verified APMC commodity mapping.`) };
  if (!demoMode && !(settings.mandiState ?? "").trim()) return { result: fail("Set your state under Prices to review → Mandi settings before requesting live APMC prices.", { needsMandiSetup: true }) };
  await prepareMandi(demoMode);

  if (call.name === "get_latest_mandi_price") {
    const cached = await db.mandiPrices.get(mapping.key);
    const allHistory = await db.mandiPriceHistory.where("commodity").equals(mapping.key).sortBy("date");
    const history = allHistory.filter((point) => demoMode ? point.source === "demo" : point.source !== "demo");
    const latestPoint = history[history.length - 1];
    const usableCached = demoMode ? undefined : cached;
    const modal = usableCached?.modalPrice ?? latestPoint?.modal;
    if (!Number.isFinite(modal) || !(modal! > 0)) return { result: fail(`No valid recent APMC price is available for ${item.name}.`) };
    const fetchedAt = usableCached?.fetchedAt ?? latestPoint?.fetchedAt ?? 0;
    const source = dataSource(fetchedAt, demoMode);
    if (source === "none") return { result: fail(`No recent APMC price is available for ${item.name}.`) };
    return { result: { ok: true, source, sourceDate: usableCached?.date ?? latestPoint?.date ?? null, data: { item: item.name, commodity: mapping.key, modalPerQuintal: modal, unit: "quintal", conversionApplied: false, basis: "latest-date area average" } } };
  }

  if (call.name === "analyze_mandi_price_history") {
    const days = Math.max(2, Math.min(365, numberArg(call.arguments, "periodDays", 30)));
    const since = dateKey(Date.now() - days * DAY);
    const rows = (await db.mandiPriceHistory.where("commodity").equals(mapping.key).sortBy("date"))
      .filter((row) => row.date >= since && (demoMode ? row.source === "demo" : row.source !== "demo"));
    const validRows = rows.filter((row) => Number.isFinite(row.modal) && row.modal > 0);
    // APMC publishes wholesale prices per quintal. Preserve that scale even if
    // the owner asks for kg or a custom quantity; converting can misrepresent a
    // wholesale purchasing decision.
    const points = validRows.map((row) => ({ date: row.date, value: row.modal }));
    const stats = describeSeries(points);
    if (!stats || stats.observations < 2) return { result: fail(`There are not enough APMC observations to describe a trend for ${item.name}.`) };
    const source = dataSource(validRows[validRows.length - 1]?.fetchedAt ?? 0, demoMode);
    if (source === "none") return { result: fail(`The APMC history for ${item.name} is too old to use.`) };
    return { result: { ok: true, source, sourceDate: stats.latestDate, data: { item: item.name, commodity: mapping.key, unit: "quintal", conversionApplied: false, periodDays: days, stats, points } } };
  }

  if (call.name === "compare_mandi_prices") {
    const validRows = (await db.mandiMarketPrices.where("commodity").equals(mapping.key).toArray())
      .filter((row) => Number.isFinite(row.modal) && row.modal > 0 && row.market.trim());
    const rows = freshestMarketRows(validRows);
    if (!rows.length) return { result: fail(`No per-market comparison is available for ${item.name}.`) };
    const sorted = [...rows].sort((a, b) => a.modal - b.modal);
    const latest = Math.max(...rows.map((row) => row.fetchedAt));
    const source = dataSource(latest, demoMode);
    if (source === "none") return { result: fail(`The market comparison for ${item.name} is too old to use.`) };
    return { result: { ok: true, source, sourceDate: sorted[0].date, data: { item: item.name, unit: "quintal", conversionApplied: false, basis: "each market's latest report; same-day varieties averaged", cheapest: { market: sorted[0].market, district: sorted[0].district, modalPerQuintal: sorted[0].modal, date: sorted[0].date }, markets: sorted.slice(0, 8).map((row) => ({ market: row.market, district: row.district, modalPerQuintal: row.modal, date: row.date })) } } };
  }

  if (call.name === "assess_buying_price") {
    const timing = await getBuyTiming(mapping.key);
    if (!timing || !timing.haveEnough) return { result: fail(`At least 10 APMC observations are needed for a buying-price signal for ${item.name}.`, timing ? { observations: timing.days } : {}) };
    return { result: { ok: true, source: demoMode ? "demo" : "cached", sourceDate: null, data: { item: item.name, unit: "quintal", verdict: timing.verdict, current: timing.current, median: timing.median, currentVsMedianPct: timing.currentVsMedianPct, observations: timing.days, advisory: true } } };
  }

  return { result: fail("That tool is not implemented.") };
}
