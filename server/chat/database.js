// Open the chat database. SQLite (`node:sqlite`, built into Node) by default; Postgres when
// there is a URL. The queries are the same in both: whoever chooses the dialect is just this
// file.
//
// No native module: the server also runs inside the packaged Electron, where there is no way
// to compile anything.
import { Kysely, PostgresDialect, SqliteDialect } from "kysely";
import { Migrator } from "kysely/migration";
import { migrations } from "./migrations.js";

/**
 * Kysely's SQLite driver expects the better-sqlite3 interface. The
 * `node:sqlite` API is almost the same: parameters are spread out, not in an array,
 * and there is no `reader` — the columns determine whether the statement returns
 * rows.
 */
function adaptNodeSqlite(database) {
  return {
    close: () => database.close(),
    prepare(sql) {
      const statement = database.prepare(sql);
      const returnsRows =
        typeof statement.columns === "function"
          ? statement.columns().length > 0
          : /^\s*(select|with|pragma|values)\b|\breturning\b/i.test(sql);
      return {
        reader: returnsRows,
        all: (parameters) => statement.all(...parameters),
        run: (parameters) => statement.run(...parameters),
        iterate: (parameters) => statement.iterate(...parameters),
      };
    },
  };
}

async function sqliteDialect(file) {
  const { DatabaseSync } = await import("node:sqlite");
  const database = new DatabaseSync(file);
  // WAL lets reading and writing go together; no effect on memory.
  if (file !== ":memory:") database.exec("PRAGMA journal_mode = WAL");
  return new SqliteDialect({ database: adaptNodeSqlite(database) });
}

async function postgresDialect(url) {
  // Loaded only when used: the desktop app never talks to Postgres.
  const { default: pg } = await import("pg");
  // bigint (int8) arrives as text by default; timestamps fit comfortably in a
  // JavaScript number.
  pg.types.setTypeParser(20, Number);
  return new PostgresDialect({ pool: new pg.Pool({ connectionString: url }) });
}

/**
 * Returns a ready Kysely with the migrations applied. Callers can bring their
 * own (`migrations`) and the control-table prefix: the admin panel has its own,
 * without mixing them with the chat ones.
 */
async function migratorFor({ url, file, migrations: migrationTable, prefix }) {
  const db = new Kysely({
    dialect: url ? await postgresDialect(url) : await sqliteDialect(file),
  });
  const migrator = new Migrator({
    db,
    provider: { getMigrations: async () => migrationTable },
    migrationTableName: `${prefix}_migracoes`,
    migrationLockTableName: `${prefix}_migracoes_trava`,
  });
  return { db, migrator };
}

export async function openDatabase({ url, file, migrations: migrationTable = migrations, prefix = "chat" }) {
  const { db, migrator } = await migratorFor({
    url,
    file,
    migrations: migrationTable,
    prefix,
  });
  const { error } = await migrator.migrateToLatest();
  if (error) {
    await db.destroy();
    throw error;
  }
  return db;
}

/**
 * Lists migrations without applying them. Used by the migration script's
 * `--dry-run` mode and by diagnostics.
 */
export async function listMigrations({
  url,
  file,
  migrations: migrationTable = migrations,
  prefix = "chat",
}) {
  const { db, migrator } = await migratorFor({
    url,
    file,
    migrations: migrationTable,
    prefix,
  });
  try {
    return await migrator.getMigrations();
  } finally {
    await db.destroy();
  }
}
