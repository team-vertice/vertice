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

interface RoleEditorProps {
  role: Role | null;
  isNew: boolean;
  profile: Profile;
  myMaxRole: number;
  saving: boolean;
  onSave: (data: {
    name: string;
    color: string;
    permissions: Permission[];
  }) => void;
  onDelete: () => void;
}

function RoleEditor({
  role,
  isNew: isNew,
  profile,
  myMaxRole,
  saving,
  onSave,
  onDelete,
}: RoleEditorProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(role?.name ?? "");
  const [color, setColor] = useState(role?.color ?? ROLE_COLORS[0]);
  const [permissions, setPermissions] = useState<Permission[]>(
    role?.permissions ?? [],
  );
  const [confirming, setConfirming] = useState(false);

  const canManageRoles =
    profile.owner || profile.permissions.includes("gerenciar_cargos");
  const canEdit =
    canManageRoles &&
    (profile.owner || (role ? Number(role.position) < myMaxRole : true));
  const canDelete = Boolean(role && !role.system && canEdit);
  const missingName = name.trim().length === 0;

  const togglePermission = (key: Permission, ativo: boolean) =>
    setPermissions((current) =>
      ativo
        ? [...new Set([...current, key])]
        : current.filter((item) => item !== key),
    );

  const allowedForMe = (key: Permission) =>
    profile.owner || profile.permissions.includes(key);

  return (
    <section className="cargos__editor" aria-label={t("roles.editorAria")}>
      <span className="eyebrow">
        {isNew ? t("roles.newEyebrow") : t("roles.editingEyebrow")}
      </span>
      <h3>
        {isNew ? t("roles.newTitle") : (role?.name ?? t("roles.defaultTitle"))}
      </h3>
      {!canEdit && (
        <p className="panel-note" data-testid="cargo-sem-permissao">
          {t("roles.cannotEdit")}
        </p>
      )}

      <label htmlFor="cargoNome">{t("roles.name")}</label>
      <input
        id="cargoNome"
        maxLength={32}
        value={name}
        disabled={!canEdit}
        data-testid="cargo-nome"
        onChange={(event) => setName(event.target.value)}
      />

      <span className="cargos__rotulo">{t("roles.color")}</span>
      <div
        className="cargos__cores"
        role="group"
        aria-label={t("roles.colorAria")}
      >
        {ROLE_COLORS.map((option) => (
          <button
            key={option}
            type="button"
            className={`cargos__cor${color === option ? " is-ativa" : ""}`}
            style={{ backgroundColor: option }}
            aria-label={t("roles.colorOption", { color: option })}
            aria-pressed={color === option}
            disabled={!canEdit}
            data-testid={`cargo-cor-${option}`}
            onClick={() => setColor(option)}
          />
        ))}
        <input
          type="color"
          className="cargos__cor-livre"
          aria-label={t("roles.otherColor")}
          value={color}
          disabled={!canEdit}
          onChange={(event) => setColor(event.target.value)}
        />
      </div>

      <fieldset className="permissoes" disabled={!canEdit}>
        <legend>{t("roles.permissions")}</legend>
        {PERMISSION_CATALOG.map((item) => (
          <label className="interruptor" key={item.key}>
            <input
              type="checkbox"
              checked={permissions.includes(item.key)}
              disabled={!canEdit || !allowedForMe(item.key)}
              data-testid={`permissao-${item.key}`}
              onChange={(event) =>
                togglePermission(item.key, event.target.checked)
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
          disabled={!canEdit || missingName || saving}
          data-testid="cargo-salvar"
          onClick={() => onSave({ name: name.trim(), color: color, permissions: permissions })}
        >
          {saving
            ? t("roles.saving")
            : isNew
              ? t("roles.create")
              : t("roles.saveChanges")}
        </button>
        {canDelete &&
          (confirming ? (
            <span className="cargos__confirmar">
              <button
                type="button"
                className="secondary-button perigo"
                data-testid="cargo-deleteMessage-confirmar"
                onClick={onDelete}
              >
                {t("roles.deleteForever")}
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => setConfirming(false)}
              >
                {t("common.cancel")}
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="secondary-button perigo"
              data-testid="cargo-deleteMessage"
              onClick={() => setConfirming(true)}
            >
              {t("roles.delete")}
            </button>
          ))}
      </div>
      {role?.system && (
        <p className="modal-hint">{t("roles.systemHint")}</p>
      )}
    </section>
  );
}

interface RoleListProps {
  roles: Role[];
  members: ServerMember[];
  selectedId: string | null;
  myMaxRole: number;
  owner: boolean;
  canCreate: boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
  onMove: (id: string, direction: -1 | 1) => void;
}

function RoleList({
  roles,
  members,
  selectedId,
  myMaxRole,
  owner: owner,
  canCreate,
  onSelect,
  onNew,
  onMove,
}: RoleListProps) {
  const { t } = useTranslation();
  const count = (id: string) =>
    members.filter((member) => member.roles.some((c) => c.id === id)).length;
  const manageable = (role: Role) => owner || Number(role.position) < myMaxRole;
  const manageableRoles = roles.filter(manageable);

  return (
    <aside className="cargos__lista" aria-label={t("roles.listAria")}>
      <div className="cargos__lista-topo">
        <span className="cargos__rotulo">{t("roles.tabRoles")}</span>
        {canCreate && (
          <button
            type="button"
            className="link-button"
            data-testid="cargo-novo"
            onClick={onNew}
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

        {roles.map((role) => {
          const index = manageableRoles.findIndex((item) => item.id === role.id);
          const canMoveUp = index > 0;
          const canMoveDown = index >= 0 && index < manageableRoles.length - 1;
          return (
            <li
              key={role.id}
              className={`cargo${role.id === selectedId ? " is-selecionado" : ""}`}
              data-testid={`cargo-${role.id}`}
            >
              <button
                type="button"
                className="cargo__corpo"
                aria-pressed={role.id === selectedId}
                onClick={() => onSelect(role.id)}
              >
                <span
                  className="cargo__cor"
                  style={{ backgroundColor: role.color }}
                  aria-hidden="true"
                />
                <span className="cargo__nome">
                  <b>{roleDisplayName(role, t)}</b>
                  <small>
                    {t("roles.member", { count: count(role.id) })}
                  </small>
                </span>
              </button>
              <span className="cargo__acoes">
                <button
                  type="button"
                  className="cargo__mover"
                  aria-label={t("roles.moveUp", { name: roleDisplayName(role, t) })}
                  disabled={!canCreate || !canMoveUp}
                  data-testid={`cargo-subir-${role.id}`}
                  onClick={() => onMove(role.id, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="cargo__mover"
                  aria-label={t("roles.moveDown", { name: roleDisplayName(role, t) })}
                  disabled={!canCreate || !canMoveDown}
                  data-testid={`cargo-descer-${role.id}`}
                  onClick={() => onMove(role.id, 1)}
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


interface MembersProps {
  members: ServerMember[];
  roles: Role[];
  profile: Profile;
  myMaxRole: number;
  saving: boolean;
}

function ServerMembers({
  members,
  roles,
  profile,
  myMaxRole,
  saving,
}: MembersProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [expandedMember, setExpandedMember] = useState<string | null>(null);
  const term = search.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      members.filter((member) =>
        `${member.displayName ?? ""} ${member.userName} ${member.email ?? ""}`
          .toLowerCase()
          .includes(term),
      ),
    [members, term],
  );

  const canManageRole = (role: Role) =>
    profile.owner || Number(role.position) < myMaxRole;
  const canAssign = canInProfile(profile, "gerenciar_membros");
  const canManageMember = (member: ServerMember) =>
    canAssign &&
    !member.owner &&
    (profile.owner ||
      Math.max(0, ...member.roles.map((role) => Number(role.position))) <
        myMaxRole);

  return (
    <aside className="cargos__membros" aria-label={t("roles.membersAria")}>
      <div className="cargos__lista-topo">
        <span className="cargos__rotulo">{t("roles.members")}</span>
        <span className="cargo__contagem">{filtered.length}</span>
      </div>
      <input
        type="search"
        placeholder={t("roles.searchPlaceholder")}
        aria-label={t("roles.searchAria")}
        value={search}
        data-testid="membro-busca"
        onChange={(event) => setSearch(event.target.value)}
      />

      {filtered.length === 0 ? (
        <p className="panel-note">{t("roles.noMembers")}</p>
      ) : (
        <ul className="membros" role="list">
          {filtered.map((member) => {
            const manageable = canManageMember(member);
            const expanded = expandedMember === member.accountId;
            const name = member.displayName?.trim() || member.userName;
            const color = [...member.accountId].reduce(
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
                  aria-expanded={expanded}
                  disabled={!manageable}
                  onClick={() =>
                    setExpandedMember(expanded ? null : member.accountId)
                  }
                >
                  <UserAvatar
                    name={name}
                    avatar={member.avatar}
                    avatarMime={member.avatarMime}
                    colorIndex={color}
                  />
                  <span className="membro__nome">
                    <b>{name}</b>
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
                    {manageable ? (expanded ? "▾" : "▸") : "—"}
                  </span>
                </button>

                {expanded && manageable && (
                  <ul className="membro__cargos" role="list">
                    {roles.map((role) => {
                      const hasRole = member.roles.some((c) => c.id === role.id);
                      const manageableRole = canManageRole(role);
                      return (
                        <li key={role.id}>
                          <label className="membro__cargo">
                            <input
                              type="checkbox"
                              checked={hasRole}
                              disabled={!canAssign || !manageableRole || saving}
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
                            {!manageableRole && (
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
        {canAssign ? t("roles.assignHint") : t("roles.readOnlyHint")}
      </p>
    </aside>
  );
}


interface Props {
  open: boolean;
  onClose: () => void;
}

export function RoleManager({ open, onClose }: Props) {
  const { t } = useTranslation();
  const profile = useCall((state) => state.profile);
  const mode = useCall((state) => state.mode);
  const {
    roles: roles,
    members: members,
    myMaxRole: myMaxRole,
    selectedId: selectedId,
    loading: loading,
    saving: saving,
    error: error,
  } = useRoles();
  const [tab, setTab] = useState<"roles" | "members">("roles");
  const [creating, setCreating] = useState(false);

  const managesRoles = canInProfile(profile, "gerenciar_cargos");
  const managesMembers = canInProfile(profile, "gerenciar_membros");
  const selected = roles.find((role) => role.id === selectedId) ?? null;

  useEffect(() => {
    if (!open || mode !== "servidor") return;
    setCreating(false);
    if (!managesRoles && !managesMembers) return;
    listRoles();
    // The list of members feeds the role count and the Members tab; who
    // You only manage roles and see it in read mode.
    listMembers();
  }, [open, mode, managesRoles, managesMembers]);

  if (!open || mode !== "servidor" || !profile) return null;
  if (!managesRoles && !managesMembers) return null;

  const save = (data: {
    name: string;
    color: string;
    permissions: Permission[];
  }) => {
    if (creating || !selected) {
      createRole(data.name, data.color, data.permissions);
      setCreating(false);
      return;
    }
    editRole(selected.id, {
      name: data.name,
      color: data.color,
      permissions: data.permissions,
    });
  };

  const move = (id: string, direction: -1 | 1) => {
    const manageableRoles = roles.filter(
      (role) => profile.owner || Number(role.position) < myMaxRole,
    );
    const index = manageableRoles.findIndex((role) => role.id === id);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= manageableRoles.length) return;
    const ordered = [...manageableRoles];
    const [moved] = ordered.splice(index, 1);
    if (!moved) return;
    ordered.splice(targetIndex, 0, moved);
    reorderRoles(ordered.map((role) => role.id));
  };

  return (
    <Modal
      title={t("roles.title")}
      eyebrow={t("roles.eyebrow")}
      description={t("roles.description")}
      open
      onClose={onClose}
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
            aria-selected={tab === "roles"}
            className={tab === "roles" ? "is-ativa" : ""}
            data-testid="aba-cargos"
            onClick={() => setTab("roles")}
          >
            {t("roles.tabRoles")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "members"}
            className={tab === "members" ? "is-ativa" : ""}
            disabled={!managesMembers && !managesRoles}
            data-testid="aba-membros"
            onClick={() => {
              setTab("members");
              listMembers();
            }}
          >
            {t("roles.tabMembers")}
          </button>
        </div>

        {error && (
          <p className="cargos__erro" role="alert" data-testid="cargos-erro">
            {error}
          </p>
        )}

        {loading && roles.length === 0 ? (
          <p className="panel-note" data-testid="cargos-carregando">
            {t("roles.loading")}
          </p>
        ) : tab === "roles" ? (
          <div className="cargos__grade">
            <RoleList
              roles={roles}
              members={members}
              selectedId={selectedId}
              myMaxRole={myMaxRole}
              owner={profile.owner}
              canCreate={managesRoles}
              onSelect={(id) => {
                setCreating(false);
                useRoles.getState().select(id);
              }}
              onNew={() => {
                setCreating(true);
                useRoles.getState().select(null);
              }}
              onMove={move}
            />
            {creating || selected ? (
              <RoleEditor
                key={creating ? "novo" : (selected?.id ?? "vazio")}
                role={creating ? null : selected}
                isNew={creating}
                profile={profile}
                myMaxRole={myMaxRole}
                saving={saving}
                onSave={save}
                onDelete={() => {
                  if (selected) removeRole(selected.id);
                }}
              />
            ) : (
              <p className="panel-note">{t("roles.selectHint")}</p>
            )}
          </div>
        ) : (
          <ServerMembers
            members={members}
            roles={roles}
            profile={profile}
            myMaxRole={myMaxRole}
            saving={saving}
          />
        )}

        <p className="modal-hint cargos__rodape">{t("roles.footer")}</p>
      </div>
    </Modal>
  );
}

