create table if not exists catalogue_mutations (
  shop_id uuid not null references shops(id) on delete cascade,
  mutation_id uuid not null,
  item_id uuid not null,
  kind text not null check (kind in ('upsert', 'delete')),
  created_at timestamptz not null default now(),
  primary key (shop_id, mutation_id),
  foreign key (shop_id, item_id) references items(shop_id, id) on delete cascade
);

create index if not exists catalogue_mutations_item_idx
  on catalogue_mutations (shop_id, item_id, created_at desc);
