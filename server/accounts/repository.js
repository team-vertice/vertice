// Everything accounts read and write to the database. All you want: the rules (who can,
// hierarchy, deadlines) live in the service. Receives a Kysely and doesn't know if underneath
// is SQLite or Postgres.
//
// The schema is in English; the functions and objects that the service consumes continue with
// the protocol names (Portuguese) to not break old clients. A Translation only happens at the
// edge of the database.
import { withoutUndefined } from "../repository-utils.js";

const accountOf = (row) =>
  row && {
    id: row.id,
    usuario: row.username,
    sal: row.salt,
    hash: row.hash,
    email: row.email,
    criada_em: row.created_at,
    dono_em: row.owner_since,
    desativada_em: row.disabled_at,
    tv: row.token_version,
    exibicao: row.display_name,
    exibicao_chave: row.display_name_key,
    usuario_trocado_em: row.username_changed_at,
    idioma: row.language,
    avatar: row.avatar ?? null,
    avatar_mime: row.avatar_mime ?? null,
  };

const accountValues = (account) =>
  withoutUndefined({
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
    avatar: account.avatar,
    avatar_mime: account.avatar_mime,
  });

const roleOf = (row) =>
  row && {
    id: row.id,
    nome: row.name,
    cor: row.color,
    posicao: row.position,
    permissoes: row.permissions,
    sistema: row.system,
    criada_em: row.created_at,
  };

const roleValues = (role) =>
  withoutUndefined({
    id: role.id,
    name: role.nome,
    color: role.cor,
    position: role.posicao,
    permissions: role.permissoes,
    system: role.sistema,
    created_at: role.criada_em,
  });

const identityOf = (row) =>
  row && {
    provedor: row.provider,
    sujeito: row.subject,
    conta_id: row.account_id,
    email: row.email,
    nome: row.name,
    criada_em: row.created_at,
  };

const sessionOf = (row) =>
  row && {
    sid: row.sid,
    conta_id: row.account_id,
    papel: row.kind === "account" ? "conta" : "convidado",
    refresh_hash: row.refresh_hash,
    anterior_hash: row.previous_hash,
    geracao: row.generation,
    criada_em: row.created_at,
    expira_em: row.expires_at,
    revogada_em: row.revoked_at,
    tv: row.token_version,
    ip: row.ip,
    agente: row.user_agent,
  };

const sessionValues = (session) =>
  withoutUndefined({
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

const identityValues = (identity) =>
  withoutUndefined({
    provider: identity.provedor,
    subject: identity.sujeito,
    account_id: identity.conta_id,
    email: identity.email,
    name: identity.nome,
    created_at: identity.criada_em,
  });

export function createRepository(db) {
  const accounts = () => db.selectFrom("accounts").selectAll();
  const roles = () => db.selectFrom("account_roles").selectAll();
  const sessions = () => db.selectFrom("account_sessions").selectAll();

  return {
    // ---- accounts
    insertAccount: (account) =>
      db.insertInto("accounts").values(accountValues(account)).execute(),

    setAvatar(id, avatar, mime) {
      return db
        .updateTable("accounts")
        .set({ avatar, avatar_mime: mime })
        .where("id", "=", String(id ?? ""))
        .execute();
    },

    byId: (id) =>
      accounts()
        .where("id", "=", id)
        .executeTakeFirst()
        .then(accountOf),

    byUsername: (user) =>
      accounts()
        .where("username", "=", user)
        .executeTakeFirst()
        .then(accountOf),

    byEmail: (email) =>
      email
        ? accounts()
            .where("email", "=", email)
            .executeTakeFirst()
            .then(accountOf)
        : Promise.resolve(undefined),

    byDisplayName: (key) =>
      accounts()
        .where("display_name_key", "=", key)
        .executeTakeFirst()
        .then(accountOf),

    setDisplayName: (id, displayName, key) =>
      db
        .updateTable("accounts")
        .set({ display_name: displayName, display_name_key: key })
        .where("id", "=", id)
        .execute(),

    /**
     * Language chosen by the person; null returns to inherit the instance default.
     */
    setLanguage: (id, language) =>
      db
        .updateTable("accounts")
        .set({ language: language })
        .where("id", "=", id)
        .execute(),

    /**
     * Change your login and stamp when: this is where the deadline is counted.
     */
    setUsername: (id, user, at) =>
      db
        .updateTable("accounts")
        .set({ username: user, username_changed_at: at })
        .where("id", "=", id)
        .execute(),

    owner: () =>
      accounts()
        .where("owner_since", "is not", null)
        .orderBy("owner_since", "asc")
        .executeTakeFirst()
        .then(accountOf),

    setOwner: (id, at) =>
      db
        .updateTable("accounts")
        .set({ owner_since: at })
        .where("id", "=", id)
        .execute(),

    listAccounts: () =>
      accounts().orderBy("username", "asc").execute().then((rows) =>
        rows.map(accountOf),
      ),

    setTokenVersion: (id, tv) =>
      db
        .updateTable("accounts")
        .set({ token_version: tv })
        .where("id", "=", id)
        .execute(),

    setPassword: (id, salt, hash) =>
      db
        .updateTable("accounts")
        .set({ salt: salt, hash })
        .where("id", "=", id)
        .execute(),

    // ---- identidades (Google)
    identity: (provider, subject) =>
      db
        .selectFrom("account_identities")
        .selectAll()
        .where("provider", "=", provider)
        .where("subject", "=", subject)
        .executeTakeFirst()
        .then(identityOf),

    identitiesOfAccount: (accountId) =>
      db
        .selectFrom("account_identities")
        .selectAll()
        .where("account_id", "=", String(accountId ?? ""))
        .execute()
        .then((rows) => rows.map(identityOf)),

    identitiesBySubject: (subject) =>
      db
        .selectFrom("account_identities")
        .selectAll()
        .where("subject", "=", String(subject ?? ""))
        .orderBy("created_at", "desc")
        .execute()
        .then((rows) => rows.map(identityOf)),

    deleteIdentity: (accountId, provider) =>
      db
        .deleteFrom("account_identities")
        .where("account_id", "=", String(accountId ?? ""))
        .where("provider", "=", String(provider ?? ""))
        .execute(),

    deleteIdentityPair: (provider, subject) =>
      db
        .deleteFrom("account_identities")
        .where("provider", "=", String(provider ?? ""))
        .where("subject", "=", String(subject ?? ""))
        .execute(),

    insertIdentity: (identity) =>
      db
        .insertInto("account_identities")
        .values(identityValues(identity))
        .onConflict((oc) =>
          oc.columns(["provider", "subject"]).doNothing(),
        )
        .execute(),

    // ---- sessions
    insertSession: (session) =>
      db
        .insertInto("account_sessions")
        .values(sessionValues(session))
        .execute(),

    session: (sid) =>
      sessions()
        .where("sid", "=", sid)
        .executeTakeFirst()
        .then(sessionOf),

    sessionByRefresh: (hash) =>
      sessions()
        .where("refresh_hash", "=", hash)
        .executeTakeFirst()
        .then(sessionOf),

    sessionByPrevious: (hash) =>
      sessions()
        .where("previous_hash", "=", hash)
        .executeTakeFirst()
        .then(sessionOf),

    rotateSession: (sid, values) =>
      db
        .updateTable("account_sessions")
        .set(sessionValues({ ...values, sid }))
        .where("sid", "=", sid)
        .execute(),

    revokeSession: (sid, at) =>
      db
        .updateTable("account_sessions")
        .set({ revoked_at: at })
        .where("sid", "=", sid)
        .execute(),

    revokeAccountSessions: (accountId, at) =>
      db
        .updateTable("account_sessions")
        .set({ revoked_at: at })
        .where("account_id", "=", accountId)
        .where("revoked_at", "is", null)
        .execute(),

    deleteExpiredSessions: (limit) =>
      db
        .deleteFrom("account_sessions")
        .where("expires_at", "<", limit)
        .execute(),

    // ---- roles
    listRoles: () =>
      roles().orderBy("position", "desc").execute().then((rows) =>
        rows.map(roleOf),
      ),

    role: (id) =>
      roles()
        .where("id", "=", id)
        .executeTakeFirst()
        .then(roleOf),

    insertRole: (role) =>
      db.insertInto("account_roles").values(roleValues(role)).execute(),

    updateRole: (id, values) =>
      db
        .updateTable("account_roles")
        .set(roleValues(values))
        .where("id", "=", id)
        .execute(),

    deleteRole: (id) =>
      db.deleteFrom("account_roles").where("id", "=", id).execute(),

    /**
     * Reorder in transaction: a failure in the middle leaves no swapped roles.
     */
    reorderRoles: (list) =>
      db.transaction().execute(async (trx) => {
        for (const { id, posicao: position } of list)
          await trx
            .updateTable("account_roles")
            .set({ position: position })
            .where("id", "=", id)
            .execute();
      }),

    // ---- links
    linkRole: (accountId, roleId, at) =>
      db
        .insertInto("account_role_assignments")
        .values({
          account_id: accountId,
          role_id: roleId,
          created_at: at,
        })
        .onConflict((oc) => oc.columns(["account_id", "role_id"]).doNothing())
        .execute(),

    unlink: (accountId, roleId) =>
      db
        .deleteFrom("account_role_assignments")
        .where("account_id", "=", accountId)
        .where("role_id", "=", roleId)
        .execute(),

    rolesOfAccount: (accountId) =>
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
        .where("m.account_id", "=", accountId)
        .orderBy("c.position", "desc")
        .execute()
        .then((rows) => rows.map(roleOf)),

    links: () =>
      db
        .selectFrom("account_role_assignments")
        .selectAll()
        .execute()
        .then((rows) =>
          rows.map((row) => ({
            conta_id: row.account_id,
            cargo_id: row.role_id,
            criada_em: row.created_at,
          })),
        ),

    accountsWithRole: (roleId) =>
      db
        .selectFrom("account_role_assignments")
        .select("account_id")
        .where("role_id", "=", roleId)
        .execute()
        .then((rows) =>
          rows.map((row) => ({ conta_id: row.account_id })),
        ),

    removeLinksForRole: (roleId) =>
      db
        .deleteFrom("account_role_assignments")
        .where("role_id", "=", roleId)
        .execute(),
  };
}
