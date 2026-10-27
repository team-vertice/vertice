// Tudo o que as contas leem e gravam no banco. Só queries: as regras (quem
// pode, hierarquia, prazos) moram no serviço. Recebe um Kysely e não sabe se
// por baixo está SQLite ou Postgres.
//
// O schema é em inglês; as funções e os objetos que o serviço consome continuam
// com os nomes do protocolo (português) para não quebrar clientes antigos. A
// tradução acontece só na borda do banco.
const semUndefined = (objeto) =>
  Object.fromEntries(
    Object.entries(objeto).filter(([, valor]) => valor !== undefined),
  );

const contaDe = (linha) =>
  linha && {
    id: linha.id,
    usuario: linha.username,
    sal: linha.salt,
    hash: linha.hash,
    email: linha.email,
    criada_em: linha.created_at,
    dono_em: linha.owner_since,
    desativada_em: linha.disabled_at,
    tv: linha.token_version,
    exibicao: linha.display_name,
    exibicao_chave: linha.display_name_key,
    usuario_trocado_em: linha.username_changed_at,
    idioma: linha.language,
  };

const valoresDaConta = (conta) =>
  semUndefined({
    id: conta.id,
    username: conta.usuario,
    salt: conta.sal,
    hash: conta.hash,
    email: conta.email,
    created_at: conta.criada_em,
    owner_since: conta.dono_em,
    disabled_at: conta.desativada_em,
    token_version: conta.tv,
    display_name: conta.exibicao,
    display_name_key: conta.exibicao_chave,
    username_changed_at: conta.usuario_trocado_em,
    language: conta.idioma,
  });

const cargoDe = (linha) =>
  linha && {
    id: linha.id,
    nome: linha.name,
    cor: linha.color,
    posicao: linha.position,
    permissoes: linha.permissions,
    sistema: linha.system,
    criada_em: linha.created_at,
  };

const valoresDoCargo = (cargo) =>
  semUndefined({
    id: cargo.id,
    name: cargo.nome,
    color: cargo.cor,
    position: cargo.posicao,
    permissions: cargo.permissoes,
    system: cargo.sistema,
    created_at: cargo.criada_em,
  });

const identidadeDe = (linha) =>
  linha && {
    provedor: linha.provider,
    sujeito: linha.subject,
    conta_id: linha.account_id,
    email: linha.email,
    nome: linha.name,
    criada_em: linha.created_at,
  };

const sessaoDe = (linha) =>
  linha && {
    sid: linha.sid,
    conta_id: linha.account_id,
    papel: linha.kind === "account" ? "conta" : "convidado",
    refresh_hash: linha.refresh_hash,
    anterior_hash: linha.previous_hash,
    geracao: linha.generation,
    criada_em: linha.created_at,
    expira_em: linha.expires_at,
    revogada_em: linha.revoked_at,
    tv: linha.token_version,
    ip: linha.ip,
    agente: linha.user_agent,
  };

const valoresDaSessao = (sessao) =>
  semUndefined({
    sid: sessao.sid,
    account_id: sessao.conta_id,
    kind:
      sessao.papel === undefined
        ? undefined
        : sessao.papel === "convidado"
          ? "guest"
          : "account",
    refresh_hash: sessao.refresh_hash,
    previous_hash: sessao.anterior_hash,
    generation: sessao.geracao,
    created_at: sessao.criada_em,
    expires_at: sessao.expira_em,
    revoked_at: sessao.revogada_em,
    token_version: sessao.tv,
    ip: sessao.ip,
    user_agent: sessao.agente,
  });

const valoresDaIdentidade = (identidade) =>
  semUndefined({
    provider: identidade.provedor,
    subject: identidade.sujeito,
    account_id: identidade.conta_id,
    email: identidade.email,
    name: identidade.nome,
    created_at: identidade.criada_em,
  });

export function criarRepositorio(db) {
  const contas = () => db.selectFrom("accounts").selectAll();
  const cargos = () => db.selectFrom("account_roles").selectAll();
  const sessoes = () => db.selectFrom("account_sessions").selectAll();

  return {
    // ---- contas
    inserirConta: (conta) =>
      db.insertInto("accounts").values(valoresDaConta(conta)).execute(),

    porId: (id) =>
      contas()
        .where("id", "=", id)
        .executeTakeFirst()
        .then(contaDe),

    porUsuario: (usuario) =>
      contas()
        .where("username", "=", usuario)
        .executeTakeFirst()
        .then(contaDe),

    porEmail: (email) =>
      email
        ? contas()
            .where("email", "=", email)
            .executeTakeFirst()
            .then(contaDe)
        : Promise.resolve(undefined),

    porExibicao: (chave) =>
      contas()
        .where("display_name_key", "=", chave)
        .executeTakeFirst()
        .then(contaDe),

    definirExibicao: (id, exibicao, chave) =>
      db
        .updateTable("accounts")
        .set({ display_name: exibicao, display_name_key: chave })
        .where("id", "=", id)
        .execute(),

    /** Idioma escolhido pela pessoa; nulo volta a herdar o padrão da instância. */
    definirIdioma: (id, idioma) =>
      db
        .updateTable("accounts")
        .set({ language: idioma })
        .where("id", "=", id)
        .execute(),

    /** Troca o login e carimba quando: é daqui que o prazo é contado. */
    definirUsuario: (id, usuario, em) =>
      db
        .updateTable("accounts")
        .set({ username: usuario, username_changed_at: em })
        .where("id", "=", id)
        .execute(),

    dono: () =>
      contas()
        .where("owner_since", "is not", null)
        .orderBy("owner_since", "asc")
        .executeTakeFirst()
        .then(contaDe),

    definirDono: (id, em) =>
      db
        .updateTable("accounts")
        .set({ owner_since: em })
        .where("id", "=", id)
        .execute(),

    listarContas: () =>
      contas().orderBy("username", "asc").execute().then((linhas) =>
        linhas.map(contaDe),
      ),

    definirTv: (id, tv) =>
      db
        .updateTable("accounts")
        .set({ token_version: tv })
        .where("id", "=", id)
        .execute(),

    definirSenha: (id, sal, hash) =>
      db
        .updateTable("accounts")
        .set({ salt: sal, hash })
        .where("id", "=", id)
        .execute(),

    // ---- identidades (Google)
    identidade: (provedor, sujeito) =>
      db
        .selectFrom("account_identities")
        .selectAll()
        .where("provider", "=", provedor)
        .where("subject", "=", sujeito)
        .executeTakeFirst()
        .then(identidadeDe),

    inserirIdentidade: (identidade) =>
      db
        .insertInto("account_identities")
        .values(valoresDaIdentidade(identidade))
        .onConflict((oc) =>
          oc.columns(["provider", "subject"]).doNothing(),
        )
        .execute(),

    // ---- sessões
    inserirSessao: (sessao) =>
      db
        .insertInto("account_sessions")
        .values(valoresDaSessao(sessao))
        .execute(),

    sessao: (sid) =>
      sessoes()
        .where("sid", "=", sid)
        .executeTakeFirst()
        .then(sessaoDe),

    sessaoPorRefresh: (hash) =>
      sessoes()
        .where("refresh_hash", "=", hash)
        .executeTakeFirst()
        .then(sessaoDe),

    sessaoPorAnterior: (hash) =>
      sessoes()
        .where("previous_hash", "=", hash)
        .executeTakeFirst()
        .then(sessaoDe),

    rotacionarSessao: (sid, valores) =>
      db
        .updateTable("account_sessions")
        .set(valoresDaSessao({ ...valores, sid }))
        .where("sid", "=", sid)
        .execute(),

    revogarSessao: (sid, em) =>
      db
        .updateTable("account_sessions")
        .set({ revoked_at: em })
        .where("sid", "=", sid)
        .execute(),

    revogarSessoesDaConta: (contaId, em) =>
      db
        .updateTable("account_sessions")
        .set({ revoked_at: em })
        .where("account_id", "=", contaId)
        .where("revoked_at", "is", null)
        .execute(),

    apagarSessoesVencidas: (limite) =>
      db
        .deleteFrom("account_sessions")
        .where("expires_at", "<", limite)
        .execute(),

    // ---- cargos
    listarCargos: () =>
      cargos().orderBy("position", "desc").execute().then((linhas) =>
        linhas.map(cargoDe),
      ),

    cargo: (id) =>
      cargos()
        .where("id", "=", id)
        .executeTakeFirst()
        .then(cargoDe),

    inserirCargo: (cargo) =>
      db.insertInto("account_roles").values(valoresDoCargo(cargo)).execute(),

    atualizarCargo: (id, valores) =>
      db
        .updateTable("account_roles")
        .set(valoresDoCargo(valores))
        .where("id", "=", id)
        .execute(),

    removerCargo: (id) =>
      db.deleteFrom("account_roles").where("id", "=", id).execute(),

    /** Reordena em transação: uma falha no meio não deixa posições trocadas. */
    reordenarCargos: (lista) =>
      db.transaction().execute(async (trx) => {
        for (const { id, posicao } of lista)
          await trx
            .updateTable("account_roles")
            .set({ position: posicao })
            .where("id", "=", id)
            .execute();
      }),

    // ---- vínculos
    vincular: (contaId, cargoId, em) =>
      db
        .insertInto("account_role_assignments")
        .values({
          account_id: contaId,
          role_id: cargoId,
          created_at: em,
        })
        .onConflict((oc) => oc.columns(["account_id", "role_id"]).doNothing())
        .execute(),

    desvincular: (contaId, cargoId) =>
      db
        .deleteFrom("account_role_assignments")
        .where("account_id", "=", contaId)
        .where("role_id", "=", cargoId)
        .execute(),

    cargosDaConta: (contaId) =>
      db
        .selectFrom("account_role_assignments as m")
        .innerJoin("account_roles as c", "c.id", "m.role_id")
        .select([
          "c.id",
          "c.name",
          "c.color",
          "c.position",
          "c.permissions",
          "c.system",
          "c.created_at",
        ])
        .where("m.account_id", "=", contaId)
        .orderBy("c.position", "desc")
        .execute()
        .then((linhas) => linhas.map(cargoDe)),

    vinculos: () =>
      db
        .selectFrom("account_role_assignments")
        .selectAll()
        .execute()
        .then((linhas) =>
          linhas.map((linha) => ({
            conta_id: linha.account_id,
            cargo_id: linha.role_id,
            criada_em: linha.created_at,
          })),
        ),

    contasDoCargo: (cargoId) =>
      db
        .selectFrom("account_role_assignments")
        .select("account_id")
        .where("role_id", "=", cargoId)
        .execute()
        .then((linhas) =>
          linhas.map((linha) => ({ conta_id: linha.account_id })),
        ),

    removerVinculosDoCargo: (cargoId) =>
      db
        .deleteFrom("account_role_assignments")
        .where("role_id", "=", cargoId)
        .execute(),
  };
}
