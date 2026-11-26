import "./RoleManager.css";
import "@/components/Switch.css";
import "@/styles/actions.css";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { roleDisplayName } from "@/lib/roles/displayName";
import { Modal } from "@/components/Modal";
import { UserAvatar } from "@/components/UserAvatar";
import {
  ROLE_COLORS,
  PERMISSION_CATALOG,
  canInProfile,
  type Role,
  type ServerMember,
  type Profile,
  type Permission,
} from "@/types/roles";
import { useRoles } from "@/stores/roles";
import { useCall } from "@/stores/call";
import {
  assignRole,
  createRole,
  editRole,
  listRoles,
  listMembers,
  removeRole,
  reorderRoles,
  removeRoleFrom,
} from "@/lib/roles/client";

const OWNER = { color: "#f0c674" };

interface EditorProps {
  cargo: Role | null;
  novo: boolean;
  perfil: Profile;
  meuCargoMaximo: number;
  salvando: boolean;
  aoSalvar: (data: {
    name: string;
    color: string;
    permissions: Permission[];
  }) => void;
  aoApagar: () => void;
}

function EditorDeCargo({
  cargo,
  novo: newValue,
  perfil,
  meuCargoMaximo,
  salvando,
  aoSalvar,
  aoApagar,
}: EditorProps) {
  const { t } = useTranslation();
  const [name, setNome] = useState(cargo?.name ?? "");
  const [cor, setCor] = useState(cargo?.color ?? ROLE_COLORS[0]);
  const [permissoes, setPermissoes] = useState<Permission[]>(
    cargo?.permissions ?? [],
  );
  const [confirmando, setConfirmando] = useState(false);

  const temPermissaoCargos =
    perfil.owner || perfil.permissions.includes("gerenciar_cargos");
  const podeGerir =
    temPermissaoCargos &&
    (perfil.owner || (cargo ? Number(cargo.position) < meuCargoMaximo : true));
  const podeApagar = Boolean(cargo && !cargo.system && podeGerir);
  const semNome = name.trim().length === 0;

  const alternarPermissao = (key: Permission, ativo: boolean) =>
    setPermissoes((atuais) =>
      ativo
        ? [...new Set([...atuais, key])]
        : atuais.filter((item) => item !== key),
    );

  const permitidaParaMim = (key: Permission) =>
    perfil.owner || perfil.permissions.includes(key);

  return (
    <section className="cargos__editor" aria-label={t("roles.editorAria")}>
      <span className="eyebrow">
        {newValue ? t("roles.newEyebrow") : t("roles.editingEyebrow")}
      </span>
      <h3>
        {newValue ? t("roles.newTitle") : (cargo?.name ?? t("roles.defaultTitle"))}
      </h3>
      {!podeGerir && (
        <p className="panel-note" data-testid="cargo-sem-permissao">
          {t("roles.cannotEdit")}
        </p>
      )}

      <label htmlFor="cargoNome">{t("roles.name")}</label>
      <input
        id="cargoNome"
        maxLength={32}
        value={name}
        disabled={!podeGerir}
        data-testid="cargo-nome"
        onChange={(event) => setNome(event.target.value)}
      />

      <span className="cargos__rotulo">{t("roles.color")}</span>
      <div
        className="cargos__cores"
        role="group"
        aria-label={t("roles.colorAria")}
      >
        {ROLE_COLORS.map((opcao) => (
          <button
            key={opcao}
            type="button"
            className={`cargos__cor${cor === opcao ? " is-ativa" : ""}`}
            style={{ backgroundColor: opcao }}
            aria-label={t("roles.colorOption", { cor: opcao })}
            aria-pressed={cor === opcao}
            disabled={!podeGerir}
            data-testid={`cargo-cor-${opcao}`}
            onClick={() => setCor(opcao)}
          />
        ))}
        <input
          type="color"
          className="cargos__cor-livre"
          aria-label={t("roles.otherColor")}
          value={cor}
          disabled={!podeGerir}
          onChange={(event) => setCor(event.target.value)}
        />
      </div>

      <fieldset className="permissoes" disabled={!podeGerir}>
        <legend>{t("roles.permissions")}</legend>
        {PERMISSION_CATALOG.map((item) => (
          <label className="interruptor" key={item.key}>
            <input
              type="checkbox"
              checked={permissoes.includes(item.key)}
              disabled={!podeGerir || !permitidaParaMim(item.key)}
              data-testid={`permissao-${item.key}`}
              onChange={(event) =>
                alternarPermissao(item.key, event.target.checked)
              }
            />
            <span className="interruptor__texto">
              {item.labelKey ? t(item.labelKey) : item.label}
              <small>
                {item.descriptionKey ? t(item.descriptionKey) : item.description}
              </small>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="cargos__acoes">
        <button
          type="button"
          className="primary-button"
          disabled={!podeGerir || semNome || salvando}
          data-testid="cargo-salvar"
          onClick={() => aoSalvar({ name: name.trim(), color: cor, permissions: permissoes })}
        >
          {salvando
            ? t("roles.saving")
            : newValue
              ? t("roles.create")
              : t("roles.saveChanges")}
        </button>
        {podeApagar &&
          (confirmando ? (
            <span className="cargos__confirmar">
              <button
                type="button"
                className="secondary-button perigo"
                data-testid="cargo-deleteMessage-confirmar"
                onClick={aoApagar}
              >
                {t("roles.deleteForever")}
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => setConfirmando(false)}
              >
                {t("common.cancel")}
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="secondary-button perigo"
              data-testid="cargo-deleteMessage"
              onClick={() => setConfirmando(true)}
            >
              {t("roles.delete")}
            </button>
          ))}
      </div>
      {cargo?.system && (
        <p className="modal-hint">{t("roles.systemHint")}</p>
      )}
    </section>
  );
}

interface ListaProps {
  cargos: Role[];
  membros: ServerMember[];
  selecionadoId: string | null;
  meuCargoMaximo: number;
  dono: boolean;
  podeCriar: boolean;
  aoSelecionar: (id: string) => void;
  aoNovo: () => void;
  aoMover: (id: string, direcao: -1 | 1) => void;
}

function ListaDeCargos({
  cargos,
  membros,
  selecionadoId,
  meuCargoMaximo,
  dono: owner,
  podeCriar,
  aoSelecionar,
  aoNovo,
  aoMover,
}: ListaProps) {
  const { t } = useTranslation();
  const contagem = (id: string) =>
    membros.filter((member) => member.roles.some((c) => c.id === id)).length;
  const gerivel = (role: Role) => owner || Number(role.position) < meuCargoMaximo;
  const geriveis = cargos.filter(gerivel);

  return (
    <aside className="cargos__lista" aria-label={t("roles.listAria")}>
      <div className="cargos__lista-topo">
        <span className="cargos__rotulo">{t("roles.tabRoles")}</span>
        {podeCriar && (
          <button
            type="button"
            className="link-button"
            data-testid="cargo-novo"
            onClick={aoNovo}
          >
            {t("roles.new")}
          </button>
        )}
      </div>

      <ul className="cargos__itens" role="list">
        <li className="cargo cargo--dono">
          <span className="cargo__cor" style={{ backgroundColor: OWNER.color }} />
          <span className="cargo__nome">
            <b>{t("roles.owner")}</b>
            <small>{t("roles.aboveAll")}</small>
          </span>
          <span className="cargo__contagem" title={t("roles.ownerTitle")}>
            ♛
          </span>
        </li>

        {cargos.map((role) => {
          const indice = geriveis.findIndex((item) => item.id === role.id);
          const podeSubir = indice > 0;
          const podeDescer = indice >= 0 && indice < geriveis.length - 1;
          return (
            <li
              key={role.id}
              className={`cargo${role.id === selecionadoId ? " is-selecionado" : ""}`}
              data-testid={`cargo-${role.id}`}
            >
              <button
                type="button"
                className="cargo__corpo"
                aria-pressed={role.id === selecionadoId}
                onClick={() => aoSelecionar(role.id)}
              >
                <span
                  className="cargo__cor"
                  style={{ backgroundColor: role.color }}
                  aria-hidden="true"
                />
                <span className="cargo__nome">
                  <b>{roleDisplayName(role, t)}</b>
                  <small>
                    {t("roles.member", { count: contagem(role.id) })}
                  </small>
                </span>
              </button>
              <span className="cargo__acoes">
                <button
                  type="button"
                  className="cargo__mover"
                  aria-label={t("roles.moveUp", { nome: roleDisplayName(role, t) })}
                  disabled={!podeCriar || !podeSubir}
                  data-testid={`cargo-subir-${role.id}`}
                  onClick={() => aoMover(role.id, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="cargo__mover"
                  aria-label={t("roles.moveDown", { nome: roleDisplayName(role, t) })}
                  disabled={!podeCriar || !podeDescer}
                  data-testid={`cargo-descer-${role.id}`}
                  onClick={() => aoMover(role.id, 1)}
                >
                  ↓
                </button>
              </span>
            </li>
          );
        })}
      </ul>

      <p className="modal-hint">{t("roles.orderHint")}</p>
    </aside>
  );
}


interface MembrosProps {
  membros: ServerMember[];
  cargos: Role[];
  perfil: Profile;
  meuCargoMaximo: number;
  salvando: boolean;
}

function MembrosDoServidor({
  membros,
  cargos,
  perfil,
  meuCargoMaximo,
  salvando,
}: MembrosProps) {
  const { t } = useTranslation();
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const termo = busca.trim().toLowerCase();
  const list = useMemo(
    () =>
      membros.filter((member) =>
        `${member.displayName ?? ""} ${member.userName} ${member.email ?? ""}`
          .toLowerCase()
          .includes(termo),
      ),
    [membros, termo],
  );

  const podeGerirCargo = (role: Role) =>
    perfil.owner || Number(role.position) < meuCargoMaximo;
  const podeAtribuir = canInProfile(perfil, "gerenciar_membros");
  const podeGerirMembro = (member: ServerMember) =>
    podeAtribuir &&
    !member.owner &&
    (perfil.owner ||
      Math.max(0, ...member.roles.map((role) => Number(role.position))) <
        meuCargoMaximo);

  return (
    <aside className="cargos__membros" aria-label={t("roles.membersAria")}>
      <div className="cargos__lista-topo">
        <span className="cargos__rotulo">{t("roles.members")}</span>
        <span className="cargo__contagem">{list.length}</span>
      </div>
      <input
        type="search"
        placeholder={t("roles.searchPlaceholder")}
        aria-label={t("roles.searchAria")}
        value={busca}
        data-testid="membro-busca"
        onChange={(event) => setBusca(event.target.value)}
      />

      {list.length === 0 ? (
        <p className="panel-note">{t("roles.noMembers")}</p>
      ) : (
        <ul className="membros" role="list">
          {list.map((member) => {
            const gerivel = podeGerirMembro(member);
            const expandido = aberto === member.accountId;
            const nome = member.displayName?.trim() || member.userName;
            const cor = [...member.accountId].reduce(
              (total, letra) => total + letra.charCodeAt(0),
              0,
            );
            return (
              <li
                key={member.accountId}
                className="membro"
                data-testid={`membro-${member.accountId}`}
              >
                <button
                  type="button"
                  className="membro__linha"
                  aria-expanded={expandido}
                  disabled={!gerivel}
                  onClick={() =>
                    setAberto(expandido ? null : member.accountId)
                  }
                >
                  <UserAvatar
                    name={nome}
                    avatar={member.avatar}
                    avatarMime={member.avatarMime}
                    colorIndex={cor}
                  />
                  <span className="membro__nome">
                    <b>{nome}</b>
                    {member.displayName?.trim() &&
                      member.displayName.trim() !== member.userName && (
                        <span className="membro__usuario">
                          @{member.userName}
                        </span>
                      )}
                    <small>
                      {member.owner
                        ? t("roles.owner")
                        : member.roles.length
                          ? member.roles
                              .map((c) => roleDisplayName(c, t))
                              .join(" · ")
                          : t("roles.noRole")}
                    </small>
                  </span>
                  <span className="membro__seta" aria-hidden="true">
                    {gerivel ? (expandido ? "▾" : "▸") : "—"}
                  </span>
                </button>

                {expandido && gerivel && (
                  <ul className="membro__cargos" role="list">
                    {cargos.map((role) => {
                      const has = member.roles.some((c) => c.id === role.id);
                      const gerivelCargo = podeGerirCargo(role);
                      return (
                        <li key={role.id}>
                          <label className="membro__cargo">
                            <input
                              type="checkbox"
                              checked={has}
                              disabled={!podeAtribuir || !gerivelCargo || salvando}
                              data-testid={`membro-${member.accountId}-${role.id}`}
                              onChange={(event) =>
                                event.target.checked
                                  ? assignRole(member.accountId, role.id)
                                  : removeRoleFrom(member.accountId, role.id)
                              }
                            />
                            <span
                              className="cargo__cor"
                              style={{ backgroundColor: role.color }}
                              aria-hidden="true"
                            />
                            <span>{roleDisplayName(role, t)}</span>
                            {!gerivelCargo && (
                              <small className="membro__acima">
                                {t("roles.aboveYou")}
                              </small>
                            )}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="modal-hint">
        {podeAtribuir ? t("roles.assignHint") : t("roles.readOnlyHint")}
      </p>
    </aside>
  );
}


interface Props {
  aberto: boolean;
  aoFechar: () => void;
}

export function GerenciadorDeCargos({ aberto, aoFechar }: Props) {
  const { t } = useTranslation();
  const perfil = useCall((state) => state.profile);
  const modo = useCall((state) => state.mode);
  const {
    roles: cargos,
    members: membros,
    myMaxRole: meuCargoMaximo,
    selectedId: selecionadoId,
    loading: carregando,
    saving: salvando,
    error: failure,
  } = useRoles();
  const [aba, setAba] = useState<"cargos" | "membros">("cargos");
  const [criando, setCriando] = useState(false);

  const gerenciaCargos = canInProfile(perfil, "gerenciar_cargos");
  const gerenciaMembros = canInProfile(perfil, "gerenciar_membros");
  const selecionado = cargos.find((role) => role.id === selecionadoId) ?? null;

  useEffect(() => {
    if (!aberto || modo !== "servidor") return;
    setCriando(false);
    if (!gerenciaCargos && !gerenciaMembros) return;
    listRoles();
    // The list of members feeds the role count and the Members tab; who
    // You only manage roles and see it in read mode.
    listMembers();
  }, [aberto, modo, gerenciaCargos, gerenciaMembros]);

  if (!aberto || modo !== "servidor" || !perfil) return null;
  if (!gerenciaCargos && !gerenciaMembros) return null;

  const save = (data: {
    name: string;
    color: string;
    permissions: Permission[];
  }) => {
    if (criando || !selecionado) {
      createRole(data.name, data.color, data.permissions);
      setCriando(false);
      return;
    }
    editRole(selecionado.id, {
      name: data.name,
      color: data.color,
      permissions: data.permissions,
    });
  };

  const move = (id: string, direcao: -1 | 1) => {
    const geriveis = cargos.filter(
      (role) => perfil.owner || Number(role.position) < meuCargoMaximo,
    );
    const indice = geriveis.findIndex((role) => role.id === id);
    const alvo = indice + direcao;
    if (indice < 0 || alvo < 0 || alvo >= geriveis.length) return;
    const ordenados = [...geriveis];
    const [movido] = ordenados.splice(indice, 1);
    if (!movido) return;
    ordenados.splice(alvo, 0, movido);
    reorderRoles(ordenados.map((role) => role.id));
  };

  return (
    <Modal
      title={t("roles.title")}
      eyebrow={t("roles.eyebrow")}
      description={t("roles.description")}
      open
      onClose={aoFechar}
      testId="modal-cargos"
      className="modal--cargos"
    >
      <div className="cargos">
        <div
          className="cargos__abas"
          role="tablist"
          aria-label={t("roles.tabsAria")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={aba === "cargos"}
            className={aba === "cargos" ? "is-ativa" : ""}
            data-testid="aba-cargos"
            onClick={() => setAba("cargos")}
          >
            {t("roles.tabRoles")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "membros"}
            className={aba === "membros" ? "is-ativa" : ""}
            disabled={!gerenciaMembros && !gerenciaCargos}
            data-testid="aba-membros"
            onClick={() => {
              setAba("membros");
              listMembers();
            }}
          >
            {t("roles.tabMembers")}
          </button>
        </div>

        {failure && (
          <p className="cargos__erro" role="alert" data-testid="cargos-erro">
            {failure}
          </p>
        )}

        {carregando && cargos.length === 0 ? (
          <p className="panel-note" data-testid="cargos-carregando">
            {t("roles.loading")}
          </p>
        ) : aba === "cargos" ? (
          <div className="cargos__grade">
            <ListaDeCargos
              cargos={cargos}
              membros={membros}
              selecionadoId={selecionadoId}
              meuCargoMaximo={meuCargoMaximo}
              dono={perfil.owner}
              podeCriar={gerenciaCargos}
              aoSelecionar={(id) => {
                setCriando(false);
                useRoles.getState().select(id);
              }}
              aoNovo={() => {
                setCriando(true);
                useRoles.getState().select(null);
              }}
              aoMover={move}
            />
            {criando || selecionado ? (
              <EditorDeCargo
                key={criando ? "novo" : (selecionado?.id ?? "vazio")}
                cargo={criando ? null : selecionado}
                novo={criando}
                perfil={perfil}
                meuCargoMaximo={meuCargoMaximo}
                salvando={salvando}
                aoSalvar={save}
                aoApagar={() => {
                  if (selecionado) removeRole(selecionado.id);
                }}
              />
            ) : (
              <p className="panel-note">{t("roles.selectHint")}</p>
            )}
          </div>
        ) : (
          <MembrosDoServidor
            membros={membros}
            cargos={cargos}
            perfil={perfil}
            meuCargoMaximo={meuCargoMaximo}
            salvando={salvando}
          />
        )}

        <p className="modal-hint cargos__rodape">{t("roles.footer")}</p>
      </div>
    </Modal>
  );
}

