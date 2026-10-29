// Open the chat database. SQLite (`node:sqlite`, built into Node) by default; Postgres when
// there is a URL. The queries are the same in both: whoever chooses the dialect is just this
// file.
//
// No native module: the server also runs inside the packaged Electron, where there is no way
// to compile anything.
import { Kysely, PostgresDialect, SqliteDialect } from "kysely";
import { Migrator } from "kysely/migration";
import { migracoes } from "./migrations.js";

/**
 * Kysely's SQLite driver expects the better-sqlite3 interface. The
 * `node:sqlite` API is almost the same: parameters are spread out, not in an array,
 * and there is no `reader` — the columns determine whether the statement returns
 * rows.
 */
function adaptarNodeSqlite(banco) {
  return {
    close: () => banco.close(),
    prepare(sql) {
      const instrucao = banco.prepare(sql);
      const devolveLinhas =
        typeof instrucao.columns === "function"
          ? instrucao.columns().length > 0
          : /^\s*(select|with|pragma|values)\b|\breturning\b/i.test(sql);
      return {
        reader: devolveLinhas,
        all: (parametros) => instrucao.all(...parametros),
        run: (parametros) => instrucao.run(...parametros),
        iterate: (parametros) => instrucao.iterate(...parametros),
      };
    },
  };
}

async function dialetoSqlite(file) {
  const { DatabaseSync } = await import("node:sqlite");
  const banco = new DatabaseSync(file);
  // WAL lets reading and writing go together; no effect on memory.
  if (file !== ":memory:") banco.exec("PRAGMA journal_mode = WAL");
  return new SqliteDialect({ database: adaptarNodeSqlite(banco) });
}

async function dialetoPostgres(url) {
  // Loaded only when used: the desktop app never talks to Postgres.
  const { default: pg } = await import("pg");
  // bigint (int8) arrives as text by default; timestamps fit comfortably in a
  // JavaScript number.
  pg.types.setTypeParser(20, Number);
  return new PostgresDialect({ pool: new pg.Pool({ connectionString: url }) });
}

/**
 * Returns a ready Kysely with the migrations applied. Callers can bring their
 * own (`migracoes`) and the control-table prefix: the admin panel has its own,
 * without mixing them with the chat ones.
 */
export async function abrirBanco({ url, arquivo, migracoes: dele = migracoes, prefixo = "chat" }) {
  const db = new Kysely({
    dialect: url ? await dialetoPostgres(url) : await dialetoSqlite(arquivo),
  });
  const migrador = new Migrator({
    db,
    provider: { getMigrations: async () => dele },
    migrationTableName: `${prefixo}_migracoes`,
    migrationLockTableName: `${prefixo}_migracoes_trava`,
  });
  const { error } = await migrador.migrateToLatest();
  if (error) {
    await db.destroy();
    throw error;
  }
  return db;
}
