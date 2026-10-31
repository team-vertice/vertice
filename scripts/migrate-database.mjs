// Applies every module's pending migrations to a database, including the
// Portuguese → English schema migrations. The control tables keep their old
// names (`chat_migracoes`, `contas_migracoes`, …), so an existing database
// continues from where it stopped and the script is safe to run again.
//
// Usage:
//   DATABASE_URL=postgres://… node scripts/migrate-database.mjs --dry-run
//   DATABASE_URL=postgres://… node scripts/migrate-database.mjs --yes
//   DATABASE_URL=postgres://… node scripts/migrate-database.mjs --yes --backup backup.sql
//
// `--dry-run` only lists what would run. `--yes` is required to change the
// database. `--backup` uses `pg_dump` (Postgres only) before touching anything.
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { openDatabase, listMigrations } from "../server/chat/database.js";
import { migrations as chatMigrations } from "../server/chat/migrations.js";
import { migrations as accountMigrations } from "../server/accounts/migrations.js";
import { migrations as roomMigrations } from "../server/rooms/migrations.js";
import { migrations as botMigrations } from "../server/bots/migrations.js";
import { migrations as adminMigrations } from "../server/admin/migrations.js";
import { migrations as effectMigrations } from "../server/effects/index.js";

const MODULES = [
  { name: "chat", migrations: chatMigrations, prefix: "chat", tables: ["messages"] },
  { name: "accounts", migrations: accountMigrations, prefix: "contas", tables: ["accounts"] },
  { name: "rooms", migrations: roomMigrations, prefix: "salas", tables: ["rooms"] },
  { name: "bots", migrations: botMigrations, prefix: "bots", tables: ["bots"] },
  { name: "admin", migrations: adminMigrations, prefix: "admin", tables: ["admin_events"] },
  { name: "effects", migrations: effectMigrations, prefix: "efeitos", tables: ["effects"] },
];

function parseArgs(argv) {
  const options = { dryRun: false, yes: false, backup: null, url: null, only: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--yes" || arg === "-y") options.yes = true;
    else if (arg === "--url") options.url = argv[++index] ?? null;
    else if (arg.startsWith("--url=")) options.url = arg.slice("--url=".length);
    else if (arg === "--backup") options.backup = argv[++index] ?? null;
    else if (arg.startsWith("--backup=")) options.backup = arg.slice("--backup=".length);
    else if (arg === "--only") options.only = argv[++index] ?? null;
    else if (arg.startsWith("--only=")) options.only = arg.slice("--only=".length);
    else if (arg === "--help" || arg === "-h") {
      console.log(
        [
          "Usage: DATABASE_URL=… node scripts/migrate-database.mjs [--dry-run] [--yes] [--backup file] [--only chat,accounts]",
          "",
          "  --dry-run   list pending migrations and exit",
          "  --yes       apply the migrations",
          "  --backup    run pg_dump before applying (Postgres)",
          "  --only      comma-separated module list (chat, accounts, rooms, bots, admin, effects)",
          "  --url       database URL (otherwise DATABASE_URL)",
        ].join("\n"),
      );
      process.exit(0);
    } else {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    }
  }
  return options;
}

async function backup(url, destination) {
  if (!destination) return;
  if (!url.startsWith("postgres")) {
    throw new Error("--backup only supports Postgres URLs (pg_dump).");
  }
  await new Promise((resolve, reject) => {
    const dump = spawn("pg_dump", ["--no-owner", "--no-privileges", url], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const file = createWriteStream(destination);
    let stderr = "";
    dump.stdout.pipe(file);
    dump.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    dump.on("error", (error) => {
      reject(new Error(`pg_dump failed: ${error.message}`));
    });
    dump.on("close", (code) => {
      file.close();
      if (code === 0) resolve();
      else reject(new Error(`pg_dump exited with ${code}: ${stderr.trim()}`));
    });
  });
  console.log(`Backup written to ${destination}`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const url = options.url ?? process.env.DATABASE_URL ?? "";
  if (!url) {
    console.error("Provide DATABASE_URL or --url.");
    process.exit(2);
  }

  const selected = options.only
    ? MODULES.filter((module) => options.only.split(",").map((name) => name.trim()).includes(module.name))
    : MODULES;
  if (!selected.length) {
    console.error("No module selected.");
    process.exit(2);
  }

  if (options.dryRun) {
    for (const module of selected) {
      const migrations = await listMigrations({
        url,
        migrations: module.migrations,
        prefix: module.prefix,
      });
      const pending = migrations.filter((migration) => !migration.executedAt);
      console.log(`${module.name}: ${pending.length} pending`);
      for (const migration of pending) console.log(`  - ${migration.name}`);
    }
    return;
  }

  if (!options.yes) {
    console.error(
      "This renames tables/columns and changes stored values. Re-run with --yes (or use --dry-run first).",
    );
    process.exit(1);
  }

  await backup(url, options.backup);

  for (const module of selected) {
    console.log(`Migrating ${module.name}…`);
    const db = await openDatabase({
      url,
      migrations: module.migrations,
      prefix: module.prefix,
    });
    try {
      const tables = new Set((await db.introspection.getTables()).map((table) => table.name));
      const missing = module.tables.filter((table) => !tables.has(table));
      if (missing.length) {
        throw new Error(`${module.name}: expected table(s) missing: ${missing.join(", ")}`);
      }
      console.log(`  ${module.name}: ok (${module.tables.join(", ")})`);
    } finally {
      await db.destroy();
    }
  }

  console.log("All selected modules are up to date.");
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
