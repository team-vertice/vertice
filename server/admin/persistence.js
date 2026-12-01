// Where the panel keeps what needs to survive: the event history.
// Postgres when there is URL, SQLite otherwise — same chat database, in its
// own tables (admin_*).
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

    close: () => db.destroy(),
  };
}
