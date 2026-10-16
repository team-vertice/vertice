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
  quando: e.quando,
  nivel: e.nivel,
  origem: e.origem,
  mensagem: e.mensagem,
  dados: e.dados === null || e.dados === undefined ? null : JSON.stringify(e.dados),
});
const doEvento = (l) => ({
  id: Number(l.id),
  quando: Number(l.quando),
  nivel: l.nivel,
  origem: l.origem,
  mensagem: l.mensagem,
  dados: l.dados === null ? null : JSON.parse(l.dados),
});
const doInstalador = (l) => ({
  id: l.id,
  sistema: l.sistema,
  rotulo: l.rotulo,
  versao: l.versao,
  nome: l.nome,
  tamanho: Number(l.tamanho),
  sha256: l.sha256,
  enviadoEm: Number(l.enviado_em),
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
        const linhas = await db.selectFrom("admin_eventos").selectAll().orderBy("id", "desc").limit(quantos).execute();
        return linhas.reverse().map(doEvento);
      },
      async gravar(lote) {
        if (lote.length) await db.insertInto("admin_eventos").values(lote.map(paraLinha)).execute();
      },
      /** Apaga o que é anterior a `limite` (ms desde a época). */
      async podar(limite) {
        await db.deleteFrom("admin_eventos").where("quando", "<", limite).execute();
      },
    },

    catalogo: {
      async listar() {
        return (await db.selectFrom("admin_instaladores").selectAll().execute()).map(doInstalador);
      },
      async inserir(e) {
        await db
          .insertInto("admin_instaladores")
          .values({ id: e.id, sistema: e.sistema, rotulo: e.rotulo, versao: e.versao, nome: e.nome, tamanho: e.tamanho, sha256: e.sha256, enviado_em: e.enviadoEm })
          .execute();
      },
      async remover(ids) {
        if (ids.length) await db.deleteFrom("admin_instaladores").where("id", "in", ids).execute();
      },
    },

    encerrar: () => db.destroy(),
  };
}
