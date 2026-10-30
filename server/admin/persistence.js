// Where the panel keeps what needs to survive: the event history and the
// installers catalogue. Postgres when there is URL, SQLite otherwise — same
// chat database, in its own tables (admin_*). The installer files
// they don't come here: they stay in storage (disk or MinIO).
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDatabase } from "../chat/database.js";
import { migracoes } from "./migrations.js";

const paraLinha = (e) => ({
  id: e.id,
  at: e.quando,
  level:
    e.nivel === "aviso" ? "warning" : e.nivel === "erro" ? "error" : "info",
  source: e.origem,
  message: e.mensagem,
  data:
    e.dados === null || e.dados === undefined ? null : JSON.stringify(e.dados),
});
const doEvento = (l) => ({
  id: Number(l.id),
  quando: Number(l.at),
  nivel:
    l.level === "warning" ? "aviso" : l.level === "error" ? "erro" : "info",
  origem: l.source,
  mensagem: l.message,
  dados: l.data === null ? null : JSON.parse(l.data),
});
const doInstalador = (l) => ({
  id: l.id,
  sistema: l.system,
  rotulo: l.label,
  versao: l.version,
  nome: l.name,
  tamanho: Number(l.size),
  sha256: l.sha256,
  enviadoEm: Number(l.uploaded_at),
});

/**
 * @param {{ url?: string, file?: string }} options Postgres (`url`) or SQLite (`arquivo`)
 */
export async function abrirPersistencia({ url, arquivo }) {
  // SQLite does not create the file folder itself.
  if (!url && arquivo && arquivo !== ":memory:") mkdirSync(dirname(arquivo), { recursive: true });
  const db = await openDatabase({ url, arquivo, migracoes, prefixo: "admin" });
  return {
    db,

    logs: {
      async carregar(quantos) {
        const linhas = await db
          .selectFrom("admin_events")
          .selectAll()
          .orderBy("id", "desc")
          .limit(quantos)
          .execute();
        return linhas.reverse().map(doEvento);
      },
      async gravar(lote) {
        if (lote.length)
          await db
            .insertInto("admin_events")
            .values(lote.map(paraLinha))
            .execute();
      },
      /**
 * Deletes what is before `limite` (ms since epoch).
 */
      async podar(limite) {
        await db.deleteFrom("admin_events").where("at", "<", limite).execute();
      },
    },

    catalogo: {
      async listar() {
        return (
          await db.selectFrom("admin_installers").selectAll().execute()
        ).map(doInstalador);
      },
      async inserir(e) {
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
            uploaded_at: e.enviadoEm,
          })
          .execute();
      },
      async remover(ids) {
        if (ids.length)
          await db
            .deleteFrom("admin_installers")
            .where("id", "in", ids)
            .execute();
      },
    },

    encerrar: () => db.destroy(),
  };
}
