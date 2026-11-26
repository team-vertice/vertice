// Takes the audio of the effects that are still in the database (base64) to MinIO. Uses the
// same server variables (DATABASE_URL and VERTICE_CHAT_S3_*).
// node --env-file=.env scripts/migrate-effects-to-minio.mjs --simulate # only counts
//   node --env-file=.env scripts/migrate-effects-to-minio.mjs             # migra
// Safe to repeat: only change lines that don't yet have `arquivo_id`.
import { tmpdir } from "node:os";
import { createS3Storage } from "../server/chat/storage-s3.js";
import { createEffects } from "../server/effects/index.js";

const simular = process.argv.includes("--simular");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL (the effects database).");

if (simular) {
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const columns = await client.query(
      "select column_name from information_schema.columns where table_name = 'efeitos'",
    );
    const hasFile = columns.rows.some((c) => c.column_name === "arquivo_id");
    const filter = hasFile ? "where arquivo_id is null and audio <> ''" : "where audio <> ''";
    const { rows } = await client.query(
      `select count(*)::int as n, coalesce(sum(length(audio)),0)::bigint as base64 from efeitos ${filter}`,
    );
    console.log(`Migrating: ${rows[0].n} effect(s), ${Math.round(Number(rows[0].base64) / 1024)} KB in base64.`);
  } finally {
    await client.end();
  }
} else {
  for (const name of ["VERTICE_CHAT_S3_ENDPOINT", "VERTICE_CHAT_S3_USUARIO", "VERTICE_CHAT_S3_SENHA"])
    if (!process.env[name]) throw new Error(`Set ${name}.`);
  const storage = createS3Storage({
    endpoint: process.env.VERTICE_CHAT_S3_ENDPOINT,
    bucket: process.env.VERTICE_CHAT_S3_BUCKET || "vertice",
    user: process.env.VERTICE_CHAT_S3_USUARIO,
    password: process.env.VERTICE_CHAT_S3_SENHA,
    prefix: process.env.VERTICE_EFEITOS_S3_PREFIXO || "efeitos/",
  });
  const effects = await createEffects({
    rooms: {},
    all: () => [],
    dataDir: tmpdir(),
    databaseUrl: url,
    storage,
  });
  const migrated = await effects.audioMigration;
  console.log(`Migrated: ${migrated}. Effects in the database: ${(await effects.list()).length}.`);
  await effects.close();
}
