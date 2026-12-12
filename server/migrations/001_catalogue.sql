create extension if not exists pgcrypto;

create table if not exists shops (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  api_key_hash text not null unique,
  created_at timestamptz not null default now(),
  constraint shops_slug_format check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$')
);

create table if not exists catalogue_bootstraps (
  shop_id uuid primary key references shops(id) on delete cascade,
  bootstrap_id uuid not null unique,
  item_count integer not null check (item_count >= 0),
  created_at timestamptz not null default now()
);

create table if not exists items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  name text not null,
  aliases jsonb not null default '[]'::jsonb,
  base_unit text not null,
  price_paise bigint not null check (price_paise >= 0),
  variant_group text,
  version bigint not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint items_name_not_blank check (length(btrim(name)) > 0),
  constraint items_aliases_array check (jsonb_typeof(aliases) = 'array'),
  constraint items_base_unit check (base_unit in ('kg', 'g', 'litre', 'piece', 'bunch')),
  unique (shop_id, id)
);

create unique index if not exists items_shop_name_active_unique
  on items (shop_id, lower(name))
  where deleted_at is null;

create index if not exists items_shop_updated_idx
  on items (shop_id, updated_at);

create table if not exists price_history (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  item_id uuid not null,
  old_price_paise bigint check (old_price_paise is null or old_price_paise >= 0),
  new_price_paise bigint not null check (new_price_paise >= 0),
  source text not null,
  mutation_id uuid not null,
  recorded_at timestamptz not null default now(),
  foreign key (shop_id, item_id) references items(shop_id, id) on delete cascade,
  unique (shop_id, mutation_id)
);

create index if not exists price_history_item_recorded_idx
  on price_history (shop_id, item_id, recorded_at desc);
