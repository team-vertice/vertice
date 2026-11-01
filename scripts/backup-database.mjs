// Logical local backup of a Postgres database, without pg_dump.
// Writes schema metadata plus one JSON file per table, and a manifest with row
// counts and checksums. The data is enough to inspect/restore table by table;
// the schema file records columns, constraints and indexes.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";

const url = process.argv[2] ?? process.env.DATABASE_URL ?? "";
if (!url) {
  console.error("Usage: node scripts/backup-database.mjs <DATABASE_URL> [destination]");
  process.exit(2);
}
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const destination = process.argv[3] ?? join("bkp", `vertice-${stamp}`);
await mkdir(join(destination, "data"), { recursive: true });

const pool = new pg.Pool({ connectionString: url });
const client = await pool.connect();
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const jsonSafe = (value) => {
  if (typeof value === "bigint") return { $bigint: value.toString() };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (Buffer.isBuffer(value)) return { $base64: value.toString("base64") };
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = jsonSafe(item);
    return out;
  }
  return value;
};

try {
  const { rows: tables } = await client.query(`
    select table_name
    from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name
  `);
  const manifest = { createdAt: new Date().toISOString(), tables: [], rowCounts: {} };

  const { rows: columns } = await client.query(`
    select table_name, column_name, data_type, udt_name, is_nullable,
           column_default, character_maximum_length, numeric_precision, numeric_scale
    from information_schema.columns
    where table_schema = 'public'
    order by table_name, ordinal_position
  `);
  const { rows: constraints } = await client.query(`
    select conrelid::regclass::text as table_name, conname as name,
           contype as type, pg_get_constraintdef(oid) as definition
    from pg_constraint
    where connamespace = 'public'::regnamespace
    order by 1, 2
  `);
  const { rows: indexes } = await client.query(`
    select tablename as table_name, indexname as name, indexdef as definition
    from pg_indexes
    where schemaname = 'public'
    order by 1, 2
  `);

  await writeFile(
    join(destination, "schema.json"),
    JSON.stringify({ columns, constraints, indexes }, null, 2),
  );

  for (const { table_name: table } of tables) {
    const { rows } = await client.query(`select * from "${table}"`);
    const content = JSON.stringify(jsonSafe(rows), null, 2);
    const file = join("data", `${table}.json`);
    await writeFile(join(destination, file), content);
    manifest.tables.push({ table, file, rows: rows.length, sha256: sha256(content) });
    manifest.rowCounts[table] = rows.length;
    console.log(`${table}: ${rows.length} rows`);
  }

  await writeFile(join(destination, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`Backup written to ${destination}`);
} finally {
  client.release();
  await pool.end();
}
