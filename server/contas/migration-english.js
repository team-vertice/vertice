// Traduz o schema de contas para inglês sem perder dados. As migrações
// publicadas acima continuam intactas; esta é a camada que renomeia tabelas,
// colunas, índices e os valores de sistema gravados (`papel`).
export const migracaoEnglishSchema = {
    async up(db) {
      // Índices antigos saem antes das colunas para não ficarem apontando para
      // nomes que não existem mais.
      for (const indice of [
        "contas_por_usuario",
        "contas_identidades_por_conta",
        "contas_sessoes_por_conta",
        "contas_sessoes_por_refresh",
        "contas_sessoes_por_anterior",
        "contas_cargos_por_posicao",
        "contas_membros_por_cargo",
        "contas_por_exibicao",
      ])
        await db.schema.dropIndex(indice).ifExists().execute();

      await db.schema
        .alterTable("contas")
        .renameColumn("usuario", "username")
        .execute();
      await db.schema.alterTable("contas").renameColumn("sal", "salt").execute();
      await db.schema
        .alterTable("contas")
        .renameColumn("criada_em", "created_at")
        .execute();
      await db.schema
        .alterTable("contas")
        .renameColumn("dono_em", "owner_since")
        .execute();
      await db.schema
        .alterTable("contas")
        .renameColumn("desativada_em", "disabled_at")
        .execute();
      await db.schema
        .alterTable("contas")
        .renameColumn("tv", "token_version")
        .execute();
      await db.schema
        .alterTable("contas")
        .renameColumn("exibicao", "display_name")
        .execute();
      await db.schema
        .alterTable("contas")
        .renameColumn("exibicao_chave", "display_name_key")
        .execute();
      await db.schema
        .alterTable("contas")
        .renameColumn("usuario_trocado_em", "username_changed_at")
        .execute();
      await db.schema
        .alterTable("contas")
        .renameColumn("idioma", "language")
        .execute();

      await db.schema
        .alterTable("contas_identidades")
        .renameColumn("provedor", "provider")
        .execute();
      await db.schema
        .alterTable("contas_identidades")
        .renameColumn("sujeito", "subject")
        .execute();
      await db.schema
        .alterTable("contas_identidades")
        .renameColumn("conta_id", "account_id")
        .execute();
      await db.schema
        .alterTable("contas_identidades")
        .renameColumn("nome", "name")
        .execute();
      await db.schema
        .alterTable("contas_identidades")
        .renameColumn("criada_em", "created_at")
        .execute();

      await db.schema
        .alterTable("contas_sessoes")
        .renameColumn("conta_id", "account_id")
        .execute();
      await db.schema
        .alterTable("contas_sessoes")
        .renameColumn("papel", "kind")
        .execute();
      await db.schema
        .alterTable("contas_sessoes")
        .renameColumn("anterior_hash", "previous_hash")
        .execute();
      await db.schema
        .alterTable("contas_sessoes")
        .renameColumn("geracao", "generation")
        .execute();
      await db.schema
        .alterTable("contas_sessoes")
        .renameColumn("criada_em", "created_at")
        .execute();
      await db.schema
        .alterTable("contas_sessoes")
        .renameColumn("expira_em", "expires_at")
        .execute();
      await db.schema
        .alterTable("contas_sessoes")
        .renameColumn("revogada_em", "revoked_at")
        .execute();
      await db.schema
        .alterTable("contas_sessoes")
        .renameColumn("tv", "token_version")
        .execute();
      await db.schema
        .alterTable("contas_sessoes")
        .renameColumn("agente", "user_agent")
        .execute();

      await db.schema
        .alterTable("contas_cargos")
        .renameColumn("nome", "name")
        .execute();
      await db.schema
        .alterTable("contas_cargos")
        .renameColumn("cor", "color")
        .execute();
      await db.schema
        .alterTable("contas_cargos")
        .renameColumn("posicao", "position")
        .execute();
      await db.schema
        .alterTable("contas_cargos")
        .renameColumn("permissoes", "permissions")
        .execute();
      await db.schema
        .alterTable("contas_cargos")
        .renameColumn("sistema", "system")
        .execute();
      await db.schema
        .alterTable("contas_cargos")
        .renameColumn("criada_em", "created_at")
        .execute();

      await db.schema
        .alterTable("contas_membros")
        .renameColumn("conta_id", "account_id")
        .execute();
      await db.schema
        .alterTable("contas_membros")
        .renameColumn("cargo_id", "role_id")
        .execute();
      await db.schema
        .alterTable("contas_membros")
        .renameColumn("criada_em", "created_at")
        .execute();

      await db.schema.alterTable("contas").renameTo("accounts").execute();
      await db.schema
        .alterTable("contas_identidades")
        .renameTo("account_identities")
        .execute();
      await db.schema
        .alterTable("contas_sessoes")
        .renameTo("account_sessions")
        .execute();
      await db.schema
        .alterTable("contas_cargos")
        .renameTo("account_roles")
        .execute();
      await db.schema
        .alterTable("contas_membros")
        .renameTo("account_role_assignments")
        .execute();

      await db
        .updateTable("account_sessions")
        .set({ kind: "account" })
        .where("kind", "=", "conta")
        .execute();
      await db
        .updateTable("account_sessions")
        .set({ kind: "guest" })
        .where("kind", "=", "convidado")
        .execute();

      await db.schema
        .createIndex("accounts_by_username")
        .on("accounts")
        .column("username")
        .execute();
      await db.schema
        .createIndex("account_identities_by_account")
        .on("account_identities")
        .column("account_id")
        .execute();
      await db.schema
        .createIndex("account_sessions_by_account")
        .on("account_sessions")
        .columns(["account_id", "expires_at"])
        .execute();
      await db.schema
        .createIndex("account_sessions_by_refresh")
        .on("account_sessions")
        .column("refresh_hash")
        .execute();
      await db.schema
        .createIndex("account_sessions_by_previous")
        .on("account_sessions")
        .column("previous_hash")
        .execute();
      await db.schema
        .createIndex("account_roles_by_position")
        .on("account_roles")
        .column("position")
        .execute();
      await db.schema
        .createIndex("account_role_assignments_by_role")
        .on("account_role_assignments")
        .column("role_id")
        .execute();
      await db.schema
        .createIndex("accounts_by_display_name")
        .on("accounts")
        .column("display_name_key")
        .execute();
    },
    async down(db) {
      for (const indice of [
        "accounts_by_username",
        "account_identities_by_account",
        "account_sessions_by_account",
        "account_sessions_by_refresh",
        "account_sessions_by_previous",
        "account_roles_by_position",
        "account_role_assignments_by_role",
        "accounts_by_display_name",
      ])
        await db.schema.dropIndex(indice).ifExists().execute();

      await db
        .updateTable("account_sessions")
        .set({ kind: "conta" })
        .where("kind", "=", "account")
        .execute();
      await db
        .updateTable("account_sessions")
        .set({ kind: "convidado" })
        .where("kind", "=", "guest")
        .execute();

      await db.schema.alterTable("accounts").renameTo("contas").execute();
      await db.schema
        .alterTable("account_identities")
        .renameTo("contas_identidades")
        .execute();
      await db.schema
        .alterTable("account_sessions")
        .renameTo("contas_sessoes")
        .execute();
      await db.schema
        .alterTable("account_roles")
        .renameTo("contas_cargos")
        .execute();
      await db.schema
        .alterTable("account_role_assignments")
        .renameTo("contas_membros")
        .execute();

      const voltar = async (tabela, pares) => {
        for (const [de, para] of pares)
          await db.schema
            .alterTable(tabela)
            .renameColumn(de, para)
            .execute();
      };

      await voltar("contas", [
        ["username", "usuario"],
        ["salt", "sal"],
        ["created_at", "criada_em"],
        ["owner_since", "dono_em"],
        ["disabled_at", "desativada_em"],
        ["token_version", "tv"],
        ["display_name", "exibicao"],
        ["display_name_key", "exibicao_chave"],
        ["username_changed_at", "usuario_trocado_em"],
        ["language", "idioma"],
      ]);
      await voltar("contas_identidades", [
        ["provider", "provedor"],
        ["subject", "sujeito"],
        ["account_id", "conta_id"],
        ["name", "nome"],
        ["created_at", "criada_em"],
      ]);
      await voltar("contas_sessoes", [
        ["account_id", "conta_id"],
        ["kind", "papel"],
        ["previous_hash", "anterior_hash"],
        ["generation", "geracao"],
        ["created_at", "criada_em"],
        ["expires_at", "expira_em"],
        ["revoked_at", "revogada_em"],
        ["token_version", "tv"],
        ["user_agent", "agente"],
      ]);
      await voltar("contas_cargos", [
        ["name", "nome"],
        ["color", "cor"],
        ["position", "posicao"],
        ["permissions", "permissoes"],
        ["system", "sistema"],
        ["created_at", "criada_em"],
      ]);
      await voltar("contas_membros", [
        ["account_id", "conta_id"],
        ["role_id", "cargo_id"],
        ["created_at", "criada_em"],
      ]);

      await db.schema
        .createIndex("contas_por_usuario")
        .on("contas")
        .column("usuario")
        .execute();
      await db.schema
        .createIndex("contas_identidades_por_conta")
        .on("contas_identidades")
        .column("conta_id")
        .execute();
      await db.schema
        .createIndex("contas_sessoes_por_conta")
        .on("contas_sessoes")
        .columns(["conta_id", "expira_em"])
        .execute();
      await db.schema
        .createIndex("contas_sessoes_por_refresh")
        .on("contas_sessoes")
        .column("refresh_hash")
        .execute();
      await db.schema
        .createIndex("contas_sessoes_por_anterior")
        .on("contas_sessoes")
        .column("anterior_hash")
        .execute();
      await db.schema
        .createIndex("contas_cargos_por_posicao")
        .on("contas_cargos")
        .column("posicao")
        .execute();
      await db.schema
        .createIndex("contas_membros_por_cargo")
        .on("contas_membros")
        .column("cargo_id")
        .execute();
      await db.schema
        .createIndex("contas_por_exibicao")
        .on("contas")
        .column("exibicao_chave")
        .execute();
    },
};
