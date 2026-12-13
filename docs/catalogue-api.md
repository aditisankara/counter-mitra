# Shared catalogue API

The shared catalogue is a small, client-neutral REST API for the web PWA and the
iOS app. PostgreSQL is the durable source; each client should keep its own local
offline database and synchronize when a connection is available.

## Demo authentication

Configure one or more shops on the server:

```text
DEMO_SHOP_KEYS=shop-one=a-long-demo-key,shop-two=another-long-demo-key
```

Send the matching key on every `/api/v1/*` request:

```http
X-Shop-Key: a-long-demo-key
```

The header selects the shop. Request bodies never accept a `shopId`, preventing
one client from reading or writing another shop's catalogue. This mechanism is
for the demo only and can later be replaced with device registration without
changing catalogue records or endpoint payloads.

In the PWA, enter this key under **Owner → Settings → Cloud catalogue**. On the
first connection an empty PostgreSQL shop is bootstrapped from IndexedDB,
including its existing price history. IndexedDB remains the offline cache; later
edits are placed in an outbox and retried when the app can reach the server.

## Money and identifiers

- Prices are non-negative integer paise. `4500` means ₹45.00.
- Server item identifiers, bootstrap identifiers, and mutation identifiers are
  UUIDs.
- `version` starts at 1 and increases on every price update.
- Server timestamps are ISO 8601 UTC strings.

## Read the catalogue

```http
GET /api/v1/catalogue
X-Shop-Key: a-long-demo-key
```

```json
{
  "shop": { "id": "uuid", "slug": "shop-one", "name": "shop one" },
  "items": [
    {
      "id": "uuid",
      "name": "Sugar",
      "aliases": ["chini", "sakkare"],
      "baseUnit": "kg",
      "pricePaise": 4500,
      "variantGroup": null,
      "version": 1,
      "createdAt": "2026-12-12T12:00:00.000Z",
      "updatedAt": "2026-12-12T12:00:00.000Z"
    }
  ]
}
```

## Bootstrap an empty shop

Bootstrap is allowed once per shop. Retrying the same `bootstrapId` is safe and
returns the existing catalogue. A different bootstrap against a non-empty shop
returns `409 catalogue_exists`.

```http
POST /api/v1/catalogue/bootstrap
Content-Type: application/json
X-Shop-Key: a-long-demo-key
```

```json
{
  "bootstrapId": "c62c77ba-c71c-4b23-869a-513a99da42b7",
  "items": [
    {
      "id": "75ed7ef7-8390-4a4e-a049-23f58df83c22",
      "name": "Sugar",
      "aliases": ["chini", "sakkare"],
      "baseUnit": "kg",
      "pricePaise": 4500,
      "variantGroup": null
    }
  ]
}
```

The client may omit an item's `id`; the server will generate one. Clients that
create items offline should generate and persist their own UUIDs.

## Update a price

```http
PATCH /api/v1/items/75ed7ef7-8390-4a4e-a049-23f58df83c22/price
Content-Type: application/json
X-Shop-Key: a-long-demo-key
```

```json
{
  "mutationId": "a45ed213-a1c8-4dab-9f34-238e01f9abf3",
  "pricePaise": 4800,
  "baseVersion": 1
}
```

The update of the current price and insertion of its historical record happen in
one PostgreSQL transaction. Retrying the same mutation is safe. If another
device has already changed the item, the server returns:

```json
{
  "error": "version_conflict",
  "message": "Item changed on another device",
  "currentVersion": 2,
  "currentPricePaise": 5000
}
```

## Read price history

```http
GET /api/v1/items/75ed7ef7-8390-4a4e-a049-23f58df83c22/prices
X-Shop-Key: a-long-demo-key
```

History is returned newest first, up to 200 entries.

## Offline item upsert

The PWA collapses multiple offline edits to an item into its latest complete
snapshot. `baseVersion: 0` creates it; a positive version updates it.

```http
PUT /api/v1/items/75ed7ef7-8390-4a4e-a049-23f58df83c22
Content-Type: application/json
X-Shop-Key: a-long-demo-key
```

```json
{
  "mutationId": "a45ed213-a1c8-4dab-9f34-238e01f9abf3",
  "baseVersion": 2,
  "item": {
    "name": "Sugar",
    "aliases": ["chini", "sakkare"],
    "baseUnit": "kg",
    "pricePaise": 4800,
    "variantGroup": null
  }
}
```

The mutation is idempotent. A changed price also adds a PostgreSQL history row
inside the same transaction.

## Offline item delete

```http
DELETE /api/v1/items/75ed7ef7-8390-4a4e-a049-23f58df83c22
Content-Type: application/json
X-Shop-Key: a-long-demo-key
```

```json
{
  "mutationId": "a45ed213-a1c8-4dab-9f34-238e01f9abf3",
  "baseVersion": 3
}
```

Deletes are soft deletes on PostgreSQL and are removed from catalogue reads.
