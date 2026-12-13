import { db, getSettings } from "../db/db";
import type { BaseUnit, CatalogueSyncOperation, Item, Settings } from "../db/types";

const API = "/api/v1";

export interface RemoteCatalogueItem {
  id: string;
  name: string;
  aliases: string[];
  baseUnit: BaseUnit;
  pricePaise: number;
  variantGroup: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

interface CatalogueResponse {
  items: RemoteCatalogueItem[];
}

interface ApiFailure extends Error {
  status: number;
  code: string;
  details: Record<string, unknown>;
}

function uuid(): string {
  return crypto.randomUUID();
}

function paise(rupees: number): number {
  return Math.round(rupees * 100);
}

function rupees(value: number): number {
  return value / 100;
}

function configuredKey(settings: Settings): string {
  if (settings.catalogueDemoToken?.trim()) return `demo:${settings.catalogueDemoToken.trim()}`;
  return (settings.catalogueShopKey ?? import.meta.env.VITE_SHOP_KEY ?? "").trim();
}

async function api<T>(key: string, path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (key.startsWith("demo:")) headers.set("X-Demo-Session", key.slice(5));
  else headers.set("X-Shop-Key", key);
  const response = await fetch(`${API}${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(10_000),
    headers,
  });
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const error = new Error(typeof body.message === "string" ? body.message : `Catalogue sync failed (${response.status})`) as ApiFailure;
    error.status = response.status;
    error.code = typeof body.error === "string" ? body.error : "request_failed";
    error.details = body;
    throw error;
  }
  return body as T;
}

function snapshot(item: Item): NonNullable<CatalogueSyncOperation["payload"]> {
  return {
    name: item.name,
    aliases: item.aliases,
    baseUnit: item.baseUnit,
    pricePerUnit: item.pricePerUnit,
    variantGroup: item.variantGroup ?? null,
  };
}

/** Collapse any number of offline edits into the latest complete item snapshot. */
export async function queueItemUpsert(itemId: number, syncNow = true): Promise<void> {
  const item = await db.items.get(itemId);
  if (!item) return;
  const remoteId = item.remoteId ?? uuid();
  if (!item.remoteId) await db.items.update(itemId, { remoteId, remoteVersion: 0 });
  await db.catalogueSyncOutbox.put({
    itemId,
    mutationId: uuid(),
    remoteId,
    kind: "upsert",
    baseVersion: item.remoteVersion ?? 0,
    payload: snapshot(item),
    createdAt: Date.now(),
    attempts: 0,
  });
  if (syncNow) void syncCatalogue().catch(() => undefined);
}

export async function queueItemDelete(item: Item): Promise<void> {
  if (item.id == null) return;
  const existing = await db.catalogueSyncOutbox.get(item.id);
  const remoteId = item.remoteId ?? existing?.remoteId;
  const baseVersion = item.remoteVersion ?? existing?.baseVersion ?? 0;
  if (!remoteId || baseVersion === 0) {
    await db.catalogueSyncOutbox.delete(item.id);
    return;
  }
  await db.catalogueSyncOutbox.put({
    itemId: item.id,
    mutationId: uuid(),
    remoteId,
    kind: "delete",
    baseVersion,
    createdAt: Date.now(),
    attempts: 0,
  });
}

async function bootstrap(key: string, items: Item[]): Promise<RemoteCatalogueItem[]> {
  const history = await db.priceHistory.toArray();
  const localToRemote = new Map<number, string>();
  for (const item of items) {
    if (item.id == null) continue;
    const remoteId = item.remoteId ?? uuid();
    localToRemote.set(item.id, remoteId);
    if (!item.remoteId) await db.items.update(item.id, { remoteId, remoteVersion: 0 });
  }
  const response = await api<CatalogueResponse>(key, "/catalogue/bootstrap", {
    method: "POST",
    body: JSON.stringify({
      bootstrapId: uuid(),
      items: items.flatMap((item) => item.id == null ? [] : [{
        id: localToRemote.get(item.id),
        name: item.name,
        aliases: item.aliases,
        baseUnit: item.baseUnit,
        pricePaise: paise(item.pricePerUnit),
        variantGroup: item.variantGroup ?? null,
      }]),
      priceHistory: history.flatMap((entry) => {
        const remoteId = localToRemote.get(entry.itemId);
        return remoteId ? [{
          itemId: remoteId,
          oldPricePaise: entry.oldPrice == null ? null : paise(entry.oldPrice),
          newPricePaise: paise(entry.newPrice),
          source: entry.source,
          mutationId: uuid(),
          recordedAt: new Date(entry.changedAt).toISOString(),
        }] : [];
      }),
    }),
  });
  return response.items;
}

async function applyRemote(remoteItems: RemoteCatalogueItem[]): Promise<void> {
  const [locals, pending] = await Promise.all([db.items.toArray(), db.catalogueSyncOutbox.toArray()]);
  const pendingIds = new Set(pending.map((operation) => operation.itemId));
  const pendingByRemote = new Map(pending.map((operation) => [operation.remoteId, operation]));
  const byRemote = new Map(locals.filter((item) => item.remoteId).map((item) => [item.remoteId as string, item]));
  const byName = new Map(locals.filter((item) => !item.remoteId).map((item) => [item.name.toLocaleLowerCase(), item]));
  const seen = new Set<string>();

  await db.transaction("rw", db.items, db.priceHistory, async () => {
    for (const remote of remoteItems) {
      seen.add(remote.id);
      const local = byRemote.get(remote.id) ?? byName.get(remote.name.toLocaleLowerCase());
      const changedAt = Date.parse(remote.updatedAt) || Date.now();
      if (!local && pendingByRemote.get(remote.id)?.kind === "delete") continue;
      if (local?.id != null) {
        if (pendingIds.has(local.id)) {
          await db.items.update(local.id, { remoteId: remote.id, remoteVersion: remote.version });
          continue;
        }
        const nextPrice = rupees(remote.pricePaise);
        if (local.pricePerUnit !== nextPrice) {
          await db.priceHistory.add({ itemId: local.id, oldPrice: local.pricePerUnit, newPrice: nextPrice, changedAt, source: "import" });
        }
        await db.items.update(local.id, {
          remoteId: remote.id,
          remoteVersion: remote.version,
          name: remote.name,
          aliases: remote.aliases,
          baseUnit: remote.baseUnit,
          pricePerUnit: nextPrice,
          variantGroup: remote.variantGroup,
          updatedAt: changedAt,
        });
      } else {
        const id = await db.items.add({
          remoteId: remote.id,
          remoteVersion: remote.version,
          name: remote.name,
          aliases: remote.aliases,
          baseUnit: remote.baseUnit,
          pricePerUnit: rupees(remote.pricePaise),
          variantGroup: remote.variantGroup,
          createdAt: Date.parse(remote.createdAt) || changedAt,
          updatedAt: changedAt,
        }) as number;
        await db.priceHistory.add({ itemId: id, oldPrice: null, newPrice: rupees(remote.pricePaise), changedAt, source: "import" });
      }
    }

    // PostgreSQL is authoritative for already-linked rows. Never remove a row
    // with a pending local intent; it still needs to be sent.
    for (const local of locals) {
      if (local.id != null && local.remoteId && !seen.has(local.remoteId) && !pendingIds.has(local.id)) {
        await db.items.delete(local.id);
      }
    }
  });
}

async function pushOperation(key: string, operation: CatalogueSyncOperation): Promise<void> {
  try {
    if (operation.kind === "delete") {
      await api(key, `/items/${operation.remoteId}`, {
        method: "DELETE",
        body: JSON.stringify({ mutationId: operation.mutationId, baseVersion: operation.baseVersion }),
      });
      await db.catalogueSyncOutbox.delete(operation.itemId);
      return;
    }
    const payload = operation.payload;
    if (!payload) throw new Error("Sync operation has no item payload");
    const response = await api<{ item: RemoteCatalogueItem }>(key, `/items/${operation.remoteId}`, {
      method: "PUT",
      body: JSON.stringify({
        mutationId: operation.mutationId,
        baseVersion: operation.baseVersion,
        item: { ...payload, pricePaise: paise(payload.pricePerUnit) },
      }),
    });
    await db.items.update(operation.itemId, { remoteId: response.item.id, remoteVersion: response.item.version });
    await db.catalogueSyncOutbox.delete(operation.itemId);
  } catch (error) {
    const failure = error as Partial<ApiFailure>;
    if (failure.code === "version_conflict" && typeof failure.details?.currentVersion === "number") {
      await db.catalogueSyncOutbox.update(operation.itemId, {
        baseVersion: failure.details.currentVersion,
        mutationId: uuid(),
        attempts: operation.attempts + 1,
        error: "Retrying after a newer server version",
      });
      return;
    }
    await db.catalogueSyncOutbox.update(operation.itemId, {
      attempts: operation.attempts + 1,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

let running: Promise<boolean> | null = null;

/** Pull remote truth, migrate a new shop, then flush offline edits. */
export function syncCatalogue(): Promise<boolean> {
  if (running) return running;
  running = (async () => {
    const settings = await getSettings();
    const key = configuredKey(settings);
    if (!key) {
      console.info("[catalogue-sync] skipped: connect a shop key in Owner → Settings → Cloud catalogue");
      return false;
    }
    const started = performance.now();
    console.info("[catalogue-sync] started");
    try {
      let remote = await api<CatalogueResponse>(key, "/catalogue");
      const local = await db.items.toArray();
      if (remote.items.length === 0 && local.length > 0) {
        try {
          remote = { items: await bootstrap(key, local) };
        } catch (error) {
          if ((error as Partial<ApiFailure>).code !== "catalogue_exists") throw error;
          remote = await api<CatalogueResponse>(key, "/catalogue");
        }
      }
      await applyRemote(remote.items);

      // Any local-only rows against an established remote catalogue become creates.
      const afterPull = await db.items.toArray();
      for (const item of afterPull) if (item.id != null && !item.remoteId) await queueItemUpsert(item.id);

      for (let pass = 0; pass < 2; pass++) {
        const operations = await db.catalogueSyncOutbox.orderBy("createdAt").toArray();
        if (!operations.length) break;
        for (const operation of operations) await pushOperation(key, operation);
      }
      await db.settings.update("singleton", { catalogueLastSyncedAt: Date.now(), catalogueSyncError: null });
      console.info(`[catalogue-sync] completed in ${Math.round(performance.now() - started)} ms`);
      return true;
    } catch (error) {
      console.warn("[catalogue-sync] failed", error);
      await db.settings.update("singleton", { catalogueSyncError: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  })().finally(() => { running = null; });
  return running;
}

export async function saveCatalogueShopKey(key: string): Promise<boolean> {
  await db.settings.update("singleton", { catalogueShopKey: key.trim(), catalogueDemoToken: "", catalogueSyncError: null });
  if (!key.trim()) return false;
  return syncCatalogue();
}

export async function saveDemoCatalogueSession(username: string, token: string): Promise<boolean> {
  await db.settings.update("singleton", {
    catalogueUsername: username.trim(), catalogueDemoToken: token.trim(), catalogueShopKey: "", catalogueSyncError: null,
  });
  if (!token.trim()) return false;
  return syncCatalogue();
}

