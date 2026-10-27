// Onde o painel guarda o que precisa sobreviver: o histórico de eventos e o
// catálogo de instaladores. Postgres quando há URL, SQLite senão — o mesmo
// banco do chat, em tabelas próprias (admin_*). Os arquivos dos instaladores
// não vêm para cá: ficam no armazenamento (disco ou MinIO).
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { abrirBanco } from "../chat/banco.js";
import { migracoes } from "./migracoes.js";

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

/** @param {{ url?: string, arquivo?: string }} opcoes Postgres (`url`) ou SQLite (`arquivo`) */
export async function abrirPersistencia({ url, arquivo }) {
  // O SQLite não cria a pasta do próprio arquivo.
  if (!url && arquivo && arquivo !== ":memory:") mkdirSync(dirname(arquivo), { recursive: true });
  const db = await abrirBanco({ url, arquivo, migracoes, prefixo: "admin" });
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
      /** Apaga o que é anterior a `limite` (ms desde a época). */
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
