// Abre o banco do chat. SQLite (`node:sqlite`, embutido no Node) por padrão;
// Postgres quando há uma URL. As queries são as mesmas nos dois: quem escolhe o
// dialeto é só este arquivo.
//
// Nada de módulo nativo: o servidor também roda dentro do Electron empacotado,
// onde não há como compilar nada.
import { Kysely, PostgresDialect, SqliteDialect } from "kysely";
import { Migrator } from "kysely/migration";
import { migracoes } from "./migracoes.js";

/**
 * O driver SQLite do Kysely espera a interface do better-sqlite3. O
 * `node:sqlite` é quase igual: os parâmetros vão espalhados, não num array, e
 * não há `reader` — quem diz se a instrução devolve linhas são as colunas.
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

async function dialetoSqlite(arquivo) {
  const { DatabaseSync } = await import("node:sqlite");
  const banco = new DatabaseSync(arquivo);
  // WAL deixa leitura e escrita andarem juntas; sem efeito em memória.
  if (arquivo !== ":memory:") banco.exec("PRAGMA journal_mode = WAL");
  return new SqliteDialect({ database: adaptarNodeSqlite(banco) });
}

async function dialetoPostgres(url) {
  // Carregado só quando usado: o app desktop nunca fala com Postgres.
  const { default: pg } = await import("pg");
  // bigint (int8) chega como texto por padrão; os carimbos de tempo cabem com
  // folga num número do JavaScript.
  pg.types.setTypeParser(20, Number);
  return new PostgresDialect({ pool: new pg.Pool({ connectionString: url }) });
}

/**
 * Devolve um Kysely pronto, com as migrações aplicadas. Quem usa pode trazer as
 * suas (`migracoes`) e o prefixo das tabelas de controle: o painel
 * administrativo tem as dele, sem misturar com as do chat.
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
