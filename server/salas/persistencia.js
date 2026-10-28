// Room persistence in the same database as chat. The server stores here what
// used to exist only in memory: name, password (hash), owner, permissions, and whether the
// room is permanent or temporary.
import { join } from "node:path";
import { abrirBanco } from "../chat/banco.js";
import { migracoes } from "./migracoes.js";

/** Database row → object the server uses in memory. */
export function paraSala(linha) {
  let permissoes = {};
  try {
    permissoes = JSON.parse(linha.permissions ?? "{}");
  } catch {
    permissoes = {};
  }
  return {
    code: linha.code,
    name: linha.name,
    description: linha.description ?? "",
    icon: linha.icon ?? "✦",
    tipo: linha.kind === "text" ? "texto" : "voz",
    senha:
      linha.password_salt && linha.password_hash
        ? {
            sal: Buffer.from(linha.password_salt, "base64"),
            chave: Buffer.from(linha.password_hash, "base64"),
          }
        : null,
    owner: linha.owner_account_id ?? null,
    permanente: Boolean(linha.permanent),
    temporaria: Boolean(linha.temporary),
    permissoes,
    herdaGrupo: Boolean(linha.inherits_group),
    criadaEm: Number(linha.created_at) || 0,
  };
}

/** In-memory object → database row. */
export function paraLinha(sala, agora = Date.now()) {
  return {
    code: sala.code,
    name: sala.name,
    description: sala.description ?? "",
    icon: sala.icon ?? "✦",
    kind: sala.tipo === "texto" ? "text" : "voice",
    password_salt: sala.senha
      ? Buffer.from(sala.senha.sal).toString("base64")
      : null,
    password_hash: sala.senha
      ? Buffer.from(sala.senha.chave).toString("base64")
      : null,
    owner_account_id: sala.owner ?? null,
    permanent: sala.permanente ? 1 : 0,
    temporary: sala.temporaria ? 1 : 0,
    permissions: JSON.stringify(sala.permissoes ?? {}),
    inherits_group: sala.herdaGrupo ? 1 : 0,
    created_at: sala.criadaEm ?? agora,
  };
}

/**
 * @param {object} opcoes
 * @param {string} [opcoes.databaseUrl] Postgres; without it, SQLite
 * @param {string} opcoes.dados         SQLite folder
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
        .selectFrom("rooms")
        .selectAll()
        .orderBy("created_at", "asc")
        .execute();
      return linhas.map(paraSala);
    },

    async salvar(sala) {
      await db.insertInto("rooms").values(paraLinha(sala)).execute();
    },

    /** Only the given fields; the rest of the row stays as it is. */
    async atualizar(code, campos) {
      const linha = {};
      if (campos.name !== undefined) linha.name = campos.name;
      if (campos.description !== undefined) linha.description = campos.description;
      if (campos.icon !== undefined) linha.icon = campos.icon;
      if (campos.tipo !== undefined)
        linha.kind = campos.tipo === "texto" ? "text" : "voice";
      if (campos.owner !== undefined) linha.owner_account_id = campos.owner;
      if (campos.permanente !== undefined)
        linha.permanent = campos.permanente ? 1 : 0;
      if (campos.temporaria !== undefined)
        linha.temporary = campos.temporaria ? 1 : 0;
      if (campos.permissoes !== undefined)
        linha.permissions = JSON.stringify(campos.permissoes ?? {});
      if (campos.herdaGrupo !== undefined)
        linha.inherits_group = campos.herdaGrupo ? 1 : 0;
      if (campos.senha !== undefined)
        linha.password_salt = campos.senha
          ? Buffer.from(campos.senha.sal).toString("base64")
          : null;
      if (campos.senha !== undefined)
        linha.password_hash = campos.senha
          ? Buffer.from(campos.senha.chave).toString("base64")
          : null;
      if (Object.keys(linha).length > 0)
        await db
          .updateTable("rooms")
          .set(linha)
          .where("code", "=", code)
          .execute();
    },

    async apagar(code) {
      await db.deleteFrom("rooms").where("code", "=", code).execute();
    },

    /** Group layout (JSON) — a single row, key "layout". */
    async lerGrupos() {
      const linha = await db
        .selectFrom("room_groups")
        .select("value")
        .where("key", "=", "layout")
        .executeTakeFirst();
      return linha?.value ?? null;
    },

    async salvarGrupos(valor) {
      await db
        .insertInto("room_groups")
        .values({ key: "layout", value: valor })
        .onConflict((oc) => oc.column("key").doUpdateSet({ value: valor }))
        .execute();
    },

    encerrar: () => db.destroy(),
  };
}
