import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";

export const BASE_UNITS = new Set(["kg", "g", "litre", "piece", "bunch"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function hashShopKey(key) {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

/** Shared authentication for catalogue and owner-assistant APIs. */
export async function authenticateShopKey(sql, key) {
  if (!sql || typeof key !== "string" || !key) return null;
  const [shop] = await sql`
    select id, slug, name from shops where api_key_hash = ${hashShopKey(key)}
  `;
  return shop ?? null;
}

/** Parse `shop-one=secret-one,shop-two=secret-two` demo configuration. */
export function parseDemoShopKeys(value = "") {
  if (!value.trim()) return [];
  const seen = new Set();
  return value.split(",").map((entry) => {
    const separator = entry.indexOf("=");
    const slug = entry.slice(0, separator).trim().toLowerCase();
    const key = entry.slice(separator + 1).trim();
    if (separator < 1 || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)) {
      throw new Error(`Invalid demo shop entry: ${entry}`);
    }
    if (key.length < 8) throw new Error(`Demo key for ${slug} must be at least 8 characters`);
    if (seen.has(slug)) throw new Error(`Duplicate demo shop slug: ${slug}`);
    seen.add(slug);
    return { slug, name: slug.replace(/-/g, " "), key };
  });
}

export async function provisionDemoShops(sql, configuration) {
  const shops = parseDemoShopKeys(configuration);
  for (const shop of shops) {
    const keyHash = hashShopKey(shop.key);
    await sql`
      insert into shops (slug, name, api_key_hash)
      values (${shop.slug}, ${shop.name}, ${keyHash})
      on conflict (slug) do update
      set name = excluded.name, api_key_hash = excluded.api_key_hash
    `;
  }
  return shops.length;
}

export function validateCatalogueItem(input, index = 0) {
  if (!input || typeof input !== "object") {
    throw new ApiError(400, "invalid_item", `Item ${index + 1} must be an object`);
  }
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 160) {
    throw new ApiError(400, "invalid_item", `Item ${index + 1} has an invalid name`);
  }
  if (!BASE_UNITS.has(input.baseUnit)) {
    throw new ApiError(400, "invalid_item", `Item ${index + 1} has an invalid baseUnit`);
  }
  if (!Number.isSafeInteger(input.pricePaise) || input.pricePaise < 0) {
    throw new ApiError(400, "invalid_item", `Item ${index + 1} has an invalid pricePaise`);
  }
  const aliases = Array.isArray(input.aliases)
    ? [...new Set(input.aliases.filter((alias) => typeof alias === "string").map((alias) => alias.trim()).filter(Boolean))]
    : [];
  if (aliases.length > 100 || aliases.some((alias) => alias.length > 160)) {
    throw new ApiError(400, "invalid_item", `Item ${index + 1} has invalid aliases`);
  }
  const id = input.id == null ? randomUUID() : input.id;
  if (typeof id !== "string" || !UUID.test(id)) {
    throw new ApiError(400, "invalid_item", `Item ${index + 1} has an invalid id`);
  }
  return {
    id,
    name,
    aliases,
    baseUnit: input.baseUnit,
    pricePaise: input.pricePaise,
    variantGroup:
      typeof input.variantGroup === "string" && input.variantGroup.trim()
        ? input.variantGroup.trim().slice(0, 100)
        : null,
  };
}

export function validatePriceMutation(input) {
  if (!input || typeof input !== "object") {
    throw new ApiError(400, "invalid_mutation", "Mutation body must be an object");
  }
  if (typeof input.mutationId !== "string" || !UUID.test(input.mutationId)) {
    throw new ApiError(400, "invalid_mutation", "mutationId must be a UUID");
  }
  if (!Number.isSafeInteger(input.pricePaise) || input.pricePaise < 0) {
    throw new ApiError(400, "invalid_mutation", "pricePaise must be a non-negative integer");
  }
  if (!Number.isSafeInteger(input.baseVersion) || input.baseVersion < 1) {
    throw new ApiError(400, "invalid_mutation", "baseVersion must be a positive integer");
  }
  return {
    mutationId: input.mutationId,
    pricePaise: input.pricePaise,
    baseVersion: input.baseVersion,
  };
}

export function validateItemMutation(input, itemId) {
  if (!input || typeof input !== "object") {
    throw new ApiError(400, "invalid_mutation", "Mutation body must be an object");
  }
  if (typeof input.mutationId !== "string" || !UUID.test(input.mutationId)) {
    throw new ApiError(400, "invalid_mutation", "mutationId must be a UUID");
  }
  if (!Number.isSafeInteger(input.baseVersion) || input.baseVersion < 0) {
    throw new ApiError(400, "invalid_mutation", "baseVersion must be zero or a positive integer");
  }
  return {
    mutationId: input.mutationId,
    baseVersion: input.baseVersion,
    item: validateCatalogueItem({ ...input.item, id: itemId }),
  };
}

export function validateDeleteMutation(input) {
  if (!input || typeof input !== "object" || typeof input.mutationId !== "string" || !UUID.test(input.mutationId)) {
    throw new ApiError(400, "invalid_mutation", "mutationId must be a UUID");
  }
  if (!Number.isSafeInteger(input.baseVersion) || input.baseVersion < 1) {
    throw new ApiError(400, "invalid_mutation", "baseVersion must be a positive integer");
  }
  return { mutationId: input.mutationId, baseVersion: input.baseVersion };
}

export function validateBootstrapHistory(input, itemIds) {
  if (input == null) return [];
  if (!Array.isArray(input) || input.length > 20_000) {
    throw new ApiError(400, "invalid_history", "priceHistory must be an array of at most 20000 entries");
  }
  return input.map((row, index) => {
    const oldPricePaise = row?.oldPricePaise == null ? null : row.oldPricePaise;
    const recordedAt = new Date(row?.recordedAt);
    if (!itemIds.has(row?.itemId) || typeof row?.mutationId !== "string" || !UUID.test(row.mutationId)
      || (oldPricePaise != null && (!Number.isSafeInteger(oldPricePaise) || oldPricePaise < 0))
      || !Number.isSafeInteger(row?.newPricePaise) || row.newPricePaise < 0
      || typeof row?.source !== "string" || !row.source.trim() || row.source.length > 40
      || Number.isNaN(recordedAt.getTime())) {
      throw new ApiError(400, "invalid_history", `Price history entry ${index + 1} is invalid`);
    }
    return { ...row, oldPricePaise, source: row.source.trim(), recordedAt };
  });
}

function mapItem(row) {
  return {
    id: row.id,
    name: row.name,
    aliases: row.aliases,
    baseUnit: row.base_unit,
    pricePaise: Number(row.price_paise),
    variantGroup: row.variant_group,
    version: Number(row.version),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

async function loadCatalogue(sql, shopId) {
  const rows = await sql`
    select id, name, aliases, base_unit, price_paise, variant_group,
           version, created_at, updated_at
    from items
    where shop_id = ${shopId} and deleted_at is null
    order by lower(name), id
  `;
  return rows.map(mapItem);
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function createCatalogueRouter({ sql }) {
  const router = Router();

  router.use(asyncRoute(async (req, _res, next) => {
    if (!sql) throw new ApiError(503, "database_unavailable", "Catalogue database is not configured");
    const key = req.demoShopKey || req.get("X-Shop-Key");
    if (!key) throw new ApiError(401, "shop_key_required", "X-Shop-Key is required");
    const shop = await authenticateShopKey(sql, key);
    if (!shop) throw new ApiError(401, "invalid_shop_key", "Shop key is invalid");
    req.shop = shop;
    next();
  }));

  router.get("/catalogue", asyncRoute(async (req, res) => {
    const items = await loadCatalogue(sql, req.shop.id);
    res.json({ shop: { id: req.shop.id, slug: req.shop.slug, name: req.shop.name }, items });
  }));

  router.post("/catalogue/bootstrap", asyncRoute(async (req, res) => {
    const bootstrapId = req.body?.bootstrapId;
    if (typeof bootstrapId !== "string" || !UUID.test(bootstrapId)) {
      throw new ApiError(400, "invalid_bootstrap", "bootstrapId must be a UUID");
    }
    if (!Array.isArray(req.body?.items) || req.body.items.length === 0 || req.body.items.length > 500) {
      throw new ApiError(400, "invalid_bootstrap", "items must contain between 1 and 500 entries");
    }
    const items = req.body.items.map(validateCatalogueItem);
    if (new Set(items.map((item) => item.id)).size !== items.length) {
      throw new ApiError(400, "invalid_bootstrap", "Item ids must be unique");
    }
    const priceHistory = validateBootstrapHistory(req.body.priceHistory, new Set(items.map((item) => item.id)));

    const outcome = await sql.begin(async (tx) => {
      await tx`select id from shops where id = ${req.shop.id} for update`;
      const [previous] = await tx`
        select bootstrap_id from catalogue_bootstraps where shop_id = ${req.shop.id}
      `;
      if (previous) {
        if (previous.bootstrap_id === bootstrapId) return "replayed";
        throw new ApiError(409, "catalogue_exists", "This shop already has a catalogue");
      }
      const [{ count }] = await tx`select count(*)::int as count from items where shop_id = ${req.shop.id}`;
      if (count > 0) throw new ApiError(409, "catalogue_exists", "This shop already has items");

      const historyItems = new Set(priceHistory.map((row) => row.itemId));
      for (const item of items) {
        await tx`
          insert into items (id, shop_id, name, aliases, base_unit, price_paise, variant_group)
          values (
            ${item.id}, ${req.shop.id}, ${item.name}, ${tx.json(item.aliases)},
            ${item.baseUnit}, ${item.pricePaise}, ${item.variantGroup}
          )
        `;
        if (!historyItems.has(item.id)) {
          await tx`
            insert into price_history (
              shop_id, item_id, old_price_paise, new_price_paise, source, mutation_id
            ) values (
              ${req.shop.id}, ${item.id}, null, ${item.pricePaise}, 'bootstrap', ${randomUUID()}
            )
          `;
        }
      }
      for (const row of priceHistory) {
        await tx`
          insert into price_history (
            shop_id, item_id, old_price_paise, new_price_paise, source, mutation_id, recorded_at
          ) values (
            ${req.shop.id}, ${row.itemId}, ${row.oldPricePaise}, ${row.newPricePaise},
            ${row.source}, ${row.mutationId}, ${row.recordedAt}
          )
        `;
      }
      await tx`
        insert into catalogue_bootstraps (shop_id, bootstrap_id, item_count)
        values (${req.shop.id}, ${bootstrapId}, ${items.length})
      `;
      return "created";
    });

    const catalogue = await loadCatalogue(sql, req.shop.id);
    res.status(outcome === "created" ? 201 : 200).json({ status: outcome, items: catalogue });
  }));

  router.patch("/items/:itemId/price", asyncRoute(async (req, res) => {
    if (!UUID.test(req.params.itemId)) throw new ApiError(400, "invalid_item_id", "itemId must be a UUID");
    const mutation = validatePriceMutation(req.body);

    const result = await sql.begin(async (tx) => {
      const [previous] = await tx`
        select item_id, new_price_paise
        from price_history
        where shop_id = ${req.shop.id} and mutation_id = ${mutation.mutationId}
      `;
      if (previous) {
        if (previous.item_id !== req.params.itemId || Number(previous.new_price_paise) !== mutation.pricePaise) {
          throw new ApiError(409, "mutation_reused", "mutationId was already used for another change");
        }
        const [current] = await tx`
          select id, name, aliases, base_unit, price_paise, variant_group,
                 version, created_at, updated_at
          from items where shop_id = ${req.shop.id} and id = ${req.params.itemId}
        `;
        return { status: "replayed", item: current };
      }

      const [item] = await tx`
        select * from items
        where shop_id = ${req.shop.id} and id = ${req.params.itemId} and deleted_at is null
        for update
      `;
      if (!item) throw new ApiError(404, "item_not_found", "Item was not found in this shop");
      if (Number(item.version) !== mutation.baseVersion) {
        throw new ApiError(409, "version_conflict", "Item changed on another device", {
          currentVersion: Number(item.version),
          currentPricePaise: Number(item.price_paise),
        });
      }

      const [updated] = await tx`
        update items
        set price_paise = ${mutation.pricePaise}, version = version + 1, updated_at = now()
        where shop_id = ${req.shop.id} and id = ${req.params.itemId}
        returning id, name, aliases, base_unit, price_paise, variant_group,
                  version, created_at, updated_at
      `;
      await tx`
        insert into price_history (
          shop_id, item_id, old_price_paise, new_price_paise, source, mutation_id
        ) values (
          ${req.shop.id}, ${req.params.itemId}, ${item.price_paise},
          ${mutation.pricePaise}, 'demo-api', ${mutation.mutationId}
        )
      `;
      return { status: "updated", item: updated };
    });

    res.json({ status: result.status, item: mapItem(result.item) });
  }));

  // Full item upsert used by the offline outbox. baseVersion=0 creates an item;
  // positive versions update it with optimistic concurrency.
  router.put("/items/:itemId", asyncRoute(async (req, res) => {
    if (!UUID.test(req.params.itemId)) throw new ApiError(400, "invalid_item_id", "itemId must be a UUID");
    const mutation = validateItemMutation(req.body, req.params.itemId);
    const result = await sql.begin(async (tx) => {
      const [replay] = await tx`
        select item_id, kind from catalogue_mutations
        where shop_id = ${req.shop.id} and mutation_id = ${mutation.mutationId}
      `;
      if (replay) {
        if (replay.item_id !== req.params.itemId || replay.kind !== "upsert") {
          throw new ApiError(409, "mutation_reused", "mutationId was already used for another change");
        }
        const [current] = await tx`
          select id, name, aliases, base_unit, price_paise, variant_group,
                 version, created_at, updated_at
          from items where shop_id = ${req.shop.id} and id = ${req.params.itemId} and deleted_at is null
        `;
        if (!current) throw new ApiError(404, "item_not_found", "Item was not found in this shop");
        return { status: "replayed", item: current };
      }

      const [current] = await tx`
        select * from items where shop_id = ${req.shop.id} and id = ${req.params.itemId} for update
      `;
      if (!current) {
        if (mutation.baseVersion !== 0) throw new ApiError(404, "item_not_found", "Item was not found in this shop");
        const [created] = await tx`
          insert into items (id, shop_id, name, aliases, base_unit, price_paise, variant_group)
          values (
            ${mutation.item.id}, ${req.shop.id}, ${mutation.item.name}, ${tx.json(mutation.item.aliases)},
            ${mutation.item.baseUnit}, ${mutation.item.pricePaise}, ${mutation.item.variantGroup}
          )
          returning id, name, aliases, base_unit, price_paise, variant_group,
                    version, created_at, updated_at
        `;
        await tx`
          insert into price_history (shop_id, item_id, old_price_paise, new_price_paise, source, mutation_id)
          values (${req.shop.id}, ${mutation.item.id}, null, ${mutation.item.pricePaise}, 'client-create', ${mutation.mutationId})
        `;
        await tx`
          insert into catalogue_mutations (shop_id, mutation_id, item_id, kind)
          values (${req.shop.id}, ${mutation.mutationId}, ${mutation.item.id}, 'upsert')
        `;
        return { status: "created", item: created };
      }
      if (current.deleted_at) throw new ApiError(409, "item_deleted", "Item was deleted on another device");
      if (Number(current.version) !== mutation.baseVersion) {
        throw new ApiError(409, "version_conflict", "Item changed on another device", {
          currentVersion: Number(current.version), currentPricePaise: Number(current.price_paise),
        });
      }
      const [updated] = await tx`
        update items
        set name = ${mutation.item.name}, aliases = ${tx.json(mutation.item.aliases)},
            base_unit = ${mutation.item.baseUnit}, price_paise = ${mutation.item.pricePaise},
            variant_group = ${mutation.item.variantGroup}, version = version + 1, updated_at = now()
        where shop_id = ${req.shop.id} and id = ${req.params.itemId}
        returning id, name, aliases, base_unit, price_paise, variant_group,
                  version, created_at, updated_at
      `;
      if (Number(current.price_paise) !== mutation.item.pricePaise) {
        await tx`
          insert into price_history (shop_id, item_id, old_price_paise, new_price_paise, source, mutation_id)
          values (${req.shop.id}, ${req.params.itemId}, ${current.price_paise}, ${mutation.item.pricePaise}, 'client-sync', ${mutation.mutationId})
        `;
      }
      await tx`
        insert into catalogue_mutations (shop_id, mutation_id, item_id, kind)
        values (${req.shop.id}, ${mutation.mutationId}, ${req.params.itemId}, 'upsert')
      `;
      return { status: "updated", item: updated };
    });
    res.status(result.status === "created" ? 201 : 200).json({ status: result.status, item: mapItem(result.item) });
  }));

  router.delete("/items/:itemId", asyncRoute(async (req, res) => {
    if (!UUID.test(req.params.itemId)) throw new ApiError(400, "invalid_item_id", "itemId must be a UUID");
    const mutation = validateDeleteMutation(req.body);
    const status = await sql.begin(async (tx) => {
      const [replay] = await tx`
        select item_id, kind from catalogue_mutations
        where shop_id = ${req.shop.id} and mutation_id = ${mutation.mutationId}
      `;
      if (replay) {
        if (replay.item_id !== req.params.itemId || replay.kind !== "delete") {
          throw new ApiError(409, "mutation_reused", "mutationId was already used for another change");
        }
        return "replayed";
      }
      const [item] = await tx`
        select version, deleted_at from items
        where shop_id = ${req.shop.id} and id = ${req.params.itemId} for update
      `;
      if (!item) throw new ApiError(404, "item_not_found", "Item was not found in this shop");
      if (item.deleted_at) return "deleted";
      if (Number(item.version) !== mutation.baseVersion) {
        throw new ApiError(409, "version_conflict", "Item changed on another device", { currentVersion: Number(item.version) });
      }
      await tx`
        update items set deleted_at = now(), version = version + 1, updated_at = now()
        where shop_id = ${req.shop.id} and id = ${req.params.itemId}
      `;
      await tx`
        insert into catalogue_mutations (shop_id, mutation_id, item_id, kind)
        values (${req.shop.id}, ${mutation.mutationId}, ${req.params.itemId}, 'delete')
      `;
      return "deleted";
    });
    res.json({ status });
  }));

  router.get("/items/:itemId/prices", asyncRoute(async (req, res) => {
    if (!UUID.test(req.params.itemId)) throw new ApiError(400, "invalid_item_id", "itemId must be a UUID");
    const [item] = await sql`
      select id from items
      where shop_id = ${req.shop.id} and id = ${req.params.itemId} and deleted_at is null
    `;
    if (!item) throw new ApiError(404, "item_not_found", "Item was not found in this shop");
    const rows = await sql`
      select old_price_paise, new_price_paise, source, mutation_id, recorded_at
      from price_history
      where shop_id = ${req.shop.id} and item_id = ${req.params.itemId}
      order by recorded_at desc, id desc
      limit 200
    `;
    res.json({
      itemId: req.params.itemId,
      prices: rows.map((row) => ({
        oldPricePaise: row.old_price_paise == null ? null : Number(row.old_price_paise),
        newPricePaise: Number(row.new_price_paise),
        source: row.source,
        mutationId: row.mutation_id,
        recordedAt: new Date(row.recorded_at).toISOString(),
      })),
    });
  }));

  router.use((error, _req, res, _next) => {
    if (error instanceof ApiError) {
      return res.status(error.status).json({ error: error.code, message: error.message, ...error.details });
    }
    console.error("[counter-mitra] catalogue API error", error);
    return res.status(500).json({ error: "internal_error", message: "Catalogue request failed" });
  });

  return router;
}
