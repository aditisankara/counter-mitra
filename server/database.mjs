import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";

/**
 * Connect to PostgreSQL and apply the checked-in migrations. A missing URL is
 * intentional: the offline app and the existing speech proxy still work
 * without a database.
 */
export async function connectDatabase({ url, migrationsDir }) {
  if (!url) return null;

  const sql = postgres(url, {
    max: Number(process.env.DB_POOL_SIZE || 5),
    connect_timeout: 10,
    idle_timeout: 20,
  });

  try {
    await sql`select 1`;
    await runMigrations(sql, migrationsDir);
    return sql;
  } catch (error) {
    await sql.end({ timeout: 1 }).catch(() => undefined);
    throw error;
  }
}

export async function runMigrations(sql, migrationsDir) {
  await sql`
    create table if not exists schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )
  `;

  const names = (await readdir(migrationsDir))
    .filter((name) => /^\d+.*\.sql$/.test(name))
    .sort();

  for (const name of names) {
    const [alreadyApplied] = await sql`
      select name from schema_migrations where name = ${name}
    `;
    if (alreadyApplied) continue;

    const source = await readFile(join(migrationsDir, name), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(source);
      await tx`insert into schema_migrations (name) values (${name})`;
    });
  }
}
