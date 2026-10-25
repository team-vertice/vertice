// Persistência das salas no mesmo banco do chat. O servidor guarda aqui o que
// antes só existia em memória: nome, senha (hash), dono, permissões e se a
// sala é permanente ou temporária.
import { join } from "node:path";
import { abrirBanco } from "../chat/banco.js";
import { migracoes } from "./migracoes.js";

/** Linha do banco → objeto que o servidor usa em memória. */
export function paraSala(linha) {
  let permissoes = {};
  try {
    permissoes = JSON.parse(linha.permissoes ?? "{}");
  } catch {
    permissoes = {};
  }
  return {
    code: linha.code,
    name: linha.nome,
    description: linha.descricao ?? "",
    icon: linha.icone ?? "✦",
    tipo: linha.tipo === "texto" ? "texto" : "voz",
    senha:
      linha.senha_sal && linha.senha_chave
        ? {
            sal: Buffer.from(linha.senha_sal, "base64"),
            chave: Buffer.from(linha.senha_chave, "base64"),
          }
        : null,
    owner: linha.dono_conta_id ?? null,
    permanente: Boolean(linha.permanente),
    temporaria: Boolean(linha.temporaria),
    permissoes,
    herdaGrupo: Boolean(linha.herda_grupo),
    criadaEm: Number(linha.criada_em) || 0,
  };
}

/** Objeto de memória → linha do banco. */
export function paraLinha(sala, agora = Date.now()) {
  return {
    code: sala.code,
    nome: sala.name,
    descricao: sala.description ?? "",
    icone: sala.icon ?? "✦",
    tipo: sala.tipo === "texto" ? "texto" : "voz",
    senha_sal: sala.senha ? Buffer.from(sala.senha.sal).toString("base64") : null,
    senha_chave: sala.senha ? Buffer.from(sala.senha.chave).toString("base64") : null,
    dono_conta_id: sala.owner ?? null,
    permanente: sala.permanente ? 1 : 0,
    temporaria: sala.temporaria ? 1 : 0,
    permissoes: JSON.stringify(sala.permissoes ?? {}),
    herda_grupo: sala.herdaGrupo ? 1 : 0,
    criada_em: sala.criadaEm ?? agora,
  };
}

/**
 * @param {object} opcoes
 * @param {string} [opcoes.databaseUrl] Postgres; sem ele, SQLite
 * @param {string} opcoes.dados         pasta do SQLite
 * @param {string} [opcoes.arquivoDoBanco]
 */
export async function criarPersistenciaDeSalas({
  databaseUrl,
  dados,
  arquivoDoBanco = join(dados, "salas.sqlite"),
}) {
  const db = await abrirBanco({
    url: databaseUrl,
    arquivo: arquivoDoBanco,
    migracoes,
    prefixo: "salas",
  });

  return {
    async listar() {
      const linhas = await db
        .selectFrom("salas")
        .selectAll()
        .orderBy("criada_em", "asc")
        .execute();
      return linhas.map(paraSala);
    },

    async salvar(sala) {
      await db.insertInto("salas").values(paraLinha(sala)).execute();
    },

    /** Só os campos informados; o resto da linha fica como está. */
    async atualizar(code, campos) {
      const linha = {};
      if (campos.name !== undefined) linha.nome = campos.name;
      if (campos.description !== undefined) linha.descricao = campos.description;
      if (campos.icon !== undefined) linha.icone = campos.icon;
      if (campos.tipo !== undefined) linha.tipo = campos.tipo === "texto" ? "texto" : "voz";
      if (campos.owner !== undefined) linha.dono_conta_id = campos.owner;
      if (campos.permanente !== undefined) linha.permanente = campos.permanente ? 1 : 0;
      if (campos.temporaria !== undefined) linha.temporaria = campos.temporaria ? 1 : 0;
      if (campos.permissoes !== undefined) linha.permissoes = JSON.stringify(campos.permissoes ?? {});
      if (campos.herdaGrupo !== undefined) linha.herda_grupo = campos.herdaGrupo ? 1 : 0;
      if (campos.senha !== undefined)
        linha.senha_sal = campos.senha ? Buffer.from(campos.senha.sal).toString("base64") : null;
      if (campos.senha !== undefined)
        linha.senha_chave = campos.senha ? Buffer.from(campos.senha.chave).toString("base64") : null;
      if (Object.keys(linha).length > 0)
        await db.updateTable("salas").set(linha).where("code", "=", code).execute();
    },

    async apagar(code) {
      await db.deleteFrom("salas").where("code", "=", code).execute();
    },

    /** Layout dos grupos (JSON) — uma linha só, chave "layout". */
    async lerGrupos() {
      const linha = await db
        .selectFrom("salas_grupos")
        .select("valor")
        .where("chave", "=", "layout")
        .executeTakeFirst();
      return linha?.valor ?? null;
    },

    async salvarGrupos(valor) {
      await db
        .insertInto("salas_grupos")
        .values({ chave: "layout", valor })
        .onConflict((oc) => oc.column("chave").doUpdateSet({ valor }))
        .execute();
    },

    encerrar: () => db.destroy(),
  };
}
