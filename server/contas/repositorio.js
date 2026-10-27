// Tudo o que as contas leem e gravam no banco. Só queries: as regras (quem
// pode, hierarquia, prazos) moram no serviço. Recebe um Kysely e não sabe se
// por baixo está SQLite ou Postgres.
export function criarRepositorio(db) {
  const contas = () => db.selectFrom("contas").selectAll();
  const cargos = () => db.selectFrom("contas_cargos").selectAll();
  const sessoes = () => db.selectFrom("contas_sessoes").selectAll();

  return {
    // ---- contas
    inserirConta: (conta) =>
      db.insertInto("contas").values(conta).execute(),

    porId: (id) => contas().where("id", "=", id).executeTakeFirst(),

    porUsuario: (usuario) =>
      contas().where("usuario", "=", usuario).executeTakeFirst(),

    porEmail: (email) =>
      email
        ? contas().where("email", "=", email).executeTakeFirst()
        : Promise.resolve(undefined),

    porExibicao: (chave) =>
      contas().where("exibicao_chave", "=", chave).executeTakeFirst(),

    definirExibicao: (id, exibicao, chave) =>
      db
        .updateTable("contas")
        .set({ exibicao, exibicao_chave: chave })
        .where("id", "=", id)
        .execute(),

    /** Idioma escolhido pela pessoa; nulo volta a herdar o padrão da instância. */
    definirIdioma: (id, idioma) =>
      db.updateTable("contas").set({ idioma }).where("id", "=", id).execute(),

    /** Troca o login e carimba quando: é daqui que o prazo é contado. */
    definirUsuario: (id, usuario, em) =>
      db
        .updateTable("contas")
        .set({ usuario, usuario_trocado_em: em })
        .where("id", "=", id)
        .execute(),

    dono: () =>
      contas()
        .where("dono_em", "is not", null)
        .orderBy("dono_em", "asc")
        .executeTakeFirst(),

    definirDono: (id, em) =>
      db.updateTable("contas").set({ dono_em: em }).where("id", "=", id).execute(),

    listarContas: () => contas().orderBy("usuario", "asc").execute(),

    definirTv: (id, tv) =>
      db.updateTable("contas").set({ tv }).where("id", "=", id).execute(),

    definirSenha: (id, sal, hash) =>
      db.updateTable("contas").set({ sal, hash }).where("id", "=", id).execute(),

    // ---- identidades (Google)
    identidade: (provedor, sujeito) =>
      db
        .selectFrom("contas_identidades")
        .selectAll()
        .where("provedor", "=", provedor)
        .where("sujeito", "=", sujeito)
        .executeTakeFirst(),

    inserirIdentidade: (identidade) =>
      db
        .insertInto("contas_identidades")
        .values(identidade)
        .onConflict((oc) =>
          oc.columns(["provedor", "sujeito"]).doNothing(),
        )
        .execute(),

    // ---- sessões
    inserirSessao: (sessao) =>
      db.insertInto("contas_sessoes").values(sessao).execute(),

    sessao: (sid) => sessoes().where("sid", "=", sid).executeTakeFirst(),

    sessaoPorRefresh: (hash) =>
      sessoes().where("refresh_hash", "=", hash).executeTakeFirst(),

    sessaoPorAnterior: (hash) =>
      sessoes().where("anterior_hash", "=", hash).executeTakeFirst(),

    rotacionarSessao: (sid, valores) =>
      db
        .updateTable("contas_sessoes")
        .set(valores)
        .where("sid", "=", sid)
        .execute(),

    revogarSessao: (sid, em) =>
      db
        .updateTable("contas_sessoes")
        .set({ revogada_em: em })
        .where("sid", "=", sid)
        .execute(),

    revogarSessoesDaConta: (contaId, em) =>
      db
        .updateTable("contas_sessoes")
        .set({ revogada_em: em })
        .where("conta_id", "=", contaId)
        .where("revogada_em", "is", null)
        .execute(),

    apagarSessoesVencidas: (limite) =>
      db
        .deleteFrom("contas_sessoes")
        .where("expira_em", "<", limite)
        .execute(),

    // ---- cargos
    listarCargos: () => cargos().orderBy("posicao", "desc").execute(),

    cargo: (id) => cargos().where("id", "=", id).executeTakeFirst(),

    inserirCargo: (cargo) =>
      db.insertInto("contas_cargos").values(cargo).execute(),

    atualizarCargo: (id, valores) =>
      db
        .updateTable("contas_cargos")
        .set(valores)
        .where("id", "=", id)
        .execute(),

    removerCargo: (id) =>
      db.deleteFrom("contas_cargos").where("id", "=", id).execute(),

    /** Reordena em transação: uma falha no meio não deixa posições trocadas. */
    reordenarCargos: (lista) =>
      db.transaction().execute(async (trx) => {
        for (const { id, posicao } of lista)
          await trx
            .updateTable("contas_cargos")
            .set({ posicao })
            .where("id", "=", id)
            .execute();
      }),

    // ---- vínculos
    vincular: (contaId, cargoId, em) =>
      db
        .insertInto("contas_membros")
        .values({ conta_id: contaId, cargo_id: cargoId, criada_em: em })
        .onConflict((oc) => oc.columns(["conta_id", "cargo_id"]).doNothing())
        .execute(),

    desvincular: (contaId, cargoId) =>
      db
        .deleteFrom("contas_membros")
        .where("conta_id", "=", contaId)
        .where("cargo_id", "=", cargoId)
        .execute(),

    cargosDaConta: (contaId) =>
      db
        .selectFrom("contas_membros as m")
        .innerJoin("contas_cargos as c", "c.id", "m.cargo_id")
        .select([
          "c.id",
          "c.nome",
          "c.cor",
          "c.posicao",
          "c.permissoes",
          "c.sistema",
        ])
        .where("m.conta_id", "=", contaId)
        .orderBy("c.posicao", "desc")
        .execute(),

    vinculos: () =>
      db.selectFrom("contas_membros").selectAll().execute(),

    contasDoCargo: (cargoId) =>
      db
        .selectFrom("contas_membros")
        .select("conta_id")
        .where("cargo_id", "=", cargoId)
        .execute(),

    removerVinculosDoCargo: (cargoId) =>
      db
        .deleteFrom("contas_membros")
        .where("cargo_id", "=", cargoId)
        .execute(),
  };
}
