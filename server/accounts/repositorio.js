// Everything accounts read and write to the database. All you want: the rules (who can,
// hierarchy, deadlines) live in the service. Receives a Kysely and doesn't know if underneath
// is SQLite or Postgres.
//
// The schema is in English; the functions and objects that the service consumes continue with
// the protocol names (Portuguese) to not break old clients. A Translation only happens at the
// edge of the database.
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

const valoresDaConta = (account) =>
  semUndefined({
    id: account.id,
    username: account.usuario,
    salt: account.sal,
    hash: account.hash,
    email: account.email,
    created_at: account.criada_em,
    owner_since: account.dono_em,
    disabled_at: account.desativada_em,
    token_version: account.tv,
    display_name: account.exibicao,
    display_name_key: account.exibicao_chave,
    username_changed_at: account.usuario_trocado_em,
    language: account.idioma,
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

const valoresDoCargo = (role) =>
  semUndefined({
    id: role.id,
    name: role.nome,
    color: role.cor,
    position: role.posicao,
    permissions: role.permissoes,
    system: role.sistema,
    created_at: role.criada_em,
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

const valoresDaSessao = (session) =>
  semUndefined({
    sid: session.sid,
    account_id: session.conta_id,
    kind:
      session.papel === undefined
        ? undefined
        : session.papel === "convidado"
          ? "guest"
          : "account",
    refresh_hash: session.refresh_hash,
    previous_hash: session.anterior_hash,
    generation: session.geracao,
    created_at: session.criada_em,
    expires_at: session.expira_em,
    revoked_at: session.revogada_em,
    token_version: session.tv,
    ip: session.ip,
    user_agent: session.agente,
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
  const accounts = () => db.selectFrom("accounts").selectAll();
  const roles = () => db.selectFrom("account_roles").selectAll();
  const sessoes = () => db.selectFrom("account_sessions").selectAll();

  return {
    // ---- contas
    inserirConta: (account) =>
      db.insertInto("accounts").values(valoresDaConta(account)).execute(),

    porId: (id) =>
      accounts()
        .where("id", "=", id)
        .executeTakeFirst()
        .then(contaDe),

    porUsuario: (user) =>
      accounts()
        .where("username", "=", user)
        .executeTakeFirst()
        .then(contaDe),

    porEmail: (email) =>
      email
        ? accounts()
            .where("email", "=", email)
            .executeTakeFirst()
            .then(contaDe)
        : Promise.resolve(undefined),

    porExibicao: (key) =>
      accounts()
        .where("display_name_key", "=", key)
        .executeTakeFirst()
        .then(contaDe),

    definirExibicao: (id, exibicao, key) =>
      db
        .updateTable("accounts")
        .set({ display_name: exibicao, display_name_key: key })
        .where("id", "=", id)
        .execute(),

    /**
     * Language chosen by the person; null returns to inherit the instance default.
     */
    definirIdioma: (id, language) =>
      db
        .updateTable("accounts")
        .set({ language: language })
        .where("id", "=", id)
        .execute(),

    /**
     * Change your login and stamp when: this is where the deadline is counted.
     */
    definirUsuario: (id, user, em) =>
      db
        .updateTable("accounts")
        .set({ username: user, username_changed_at: em })
        .where("id", "=", id)
        .execute(),

    dono: () =>
      accounts()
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
      accounts().orderBy("username", "asc").execute().then((linhas) =>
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

    // ---- sessions
    inserirSessao: (session) =>
      db
        .insertInto("account_sessions")
        .values(valoresDaSessao(session))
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

    rotacionarSessao: (sid, values) =>
      db
        .updateTable("account_sessions")
        .set(valoresDaSessao({ ...values, sid }))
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
      roles().orderBy("position", "desc").execute().then((linhas) =>
        linhas.map(cargoDe),
      ),

    cargo: (id) =>
      roles()
        .where("id", "=", id)
        .executeTakeFirst()
        .then(cargoDe),

    inserirCargo: (role) =>
      db.insertInto("account_roles").values(valoresDoCargo(role)).execute(),

    atualizarCargo: (id, values) =>
      db
        .updateTable("account_roles")
        .set(valoresDoCargo(values))
        .where("id", "=", id)
        .execute(),

    removerCargo: (id) =>
      db.deleteFrom("account_roles").where("id", "=", id).execute(),

    /**
     * Reorder in transaction: a failure in the middle leaves no swapped roles.
     */
    reordenarCargos: (list) =>
      db.transaction().execute(async (trx) => {
        for (const { id, posicao } of list)
          await trx
            .updateTable("account_roles")
            .set({ position: posicao })
            .where("id", "=", id)
            .execute();
      }),

    // ---- links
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
