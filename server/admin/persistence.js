// Where the panel keeps what needs to survive: the event history and the
// installers catalogue. Postgres when there is URL, SQLite otherwise — same
// chat database, in its own tables (admin_*). The installer files
// they don't come here: they stay in storage (disk or MinIO).
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDatabase } from "../chat/database.js";
import { migrations } from "./migrations.js";

const toRow = (e) => ({
  id: e.id,
  at: e.quando,
  level:
    e.nivel === "aviso" ? "warning" : e.nivel === "erro" ? "error" : "info",
  source: e.origem,
  message: e.mensagem,
  data:
    e.dados === null || e.dados === undefined ? null : JSON.stringify(e.dados),
});
const eventFrom = (l) => ({
  id: Number(l.id),
  quando: Number(l.at),
  nivel:
    l.level === "warning" ? "aviso" : l.level === "error" ? "erro" : "info",
  origem: l.source,
  mensagem: l.message,
  dados: l.data === null ? null : JSON.parse(l.data),
});
const installerFrom = (l) => ({
  id: l.id,
  sistema: l.system,
  rotulo: l.label,
  versao: l.version,
  nome: l.name,
  tamanho: Number(l.size),
  sha256: l.sha256,
  ...(l.sha512 ? { sha512: l.sha512 } : {}),
  enviadoEm: Number(l.uploaded_at),
});

/**
 * @param {{ url?: string, file?: string }} options Postgres (`url`) or SQLite (`arquivo`)
 */
export async function openPersistence({ url, file }) {
  // SQLite does not create the file folder itself.
  if (!url && file && file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = await openDatabase({ url, file, migrations, prefix: "admin" });
  return {
    db,

    logs: {
      async load(count) {
        const rows = await db
          .selectFrom("admin_events")
          .selectAll()
          .orderBy("id", "desc")
          .limit(count)
          .execute();
        return rows.reverse().map(eventFrom);
      },
      async write(batch) {
        if (batch.length)
          await db
            .insertInto("admin_events")
            .values(batch.map(toRow))
            .execute();
      },
      /**
 * Deletes what is before `limite` (ms since epoch).
 */
      async prune(limit) {
        await db.deleteFrom("admin_events").where("at", "<", limit).execute();
      },
    },

    catalog: {
      async list() {
        return (
          await db.selectFrom("admin_installers").selectAll().execute()
        ).map(installerFrom);
      },
      async insert(e) {
        await db
          .insertInto("admin_installers")
          .values({
            id: e.id,
            system: e.sistema,
            label: e.rotulo,
            version: e.versao,
            name: e.nome,
            size: e.tamanho,
            sha256: e.sha256,
            sha512: e.sha512 ?? null,
            uploaded_at: e.enviadoEm,
          })
          .execute();
      },
      async remove(ids) {
        if (ids.length)
          await db
            .deleteFrom("admin_installers")
            .where("id", "in", ids)
            .execute();
      },
      async update(id, fields) {
        if (fields.sha512 !== undefined)
          await db
            .updateTable("admin_installers")
            .set({ sha512: fields.sha512 })
            .where("id", "=", id)
            .execute();
      },
    },

    close: () => db.destroy(),
  };
}
