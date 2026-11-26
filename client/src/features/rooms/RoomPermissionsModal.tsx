import "./RoomPermissionsModal.css";
import { useEffect, useMemo, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import {
  TARGET_ALL,
  roleTarget,
  accountTarget,
  ROOM_PERMISSION_CATALOG,
  type RoomPermission,
  type PermissionValue,
} from "@/types/roles";
import { useCall } from "@/stores/call";
import { useRoomPermissions, exceptionValue } from "@/stores/roomPermissions";
import { roleDisplayName } from "@/lib/roles/displayName";
import { isMobileDevice } from "@/lib/device";
import {
  openRoomPermissions,
  openGroupPermissions,
  deleteRoom,
  setRoomInheritance,
  setRoomVpn,
  setRoomPermission,
  setGroupPermission,
  closeRoomPermissions,
} from "@/lib/rooms/client";

interface Props {
  /**
 * Open room; null closes the screen (unless a group comes).
 */
  code: string | null;
  /**
 * Open group — the exceptions that its rooms can inherit.
 */
  group?: { id: string; nome: string } | null;
  onClose: () => void;
}

interface PermissionTarget {
  id: string;
  nome: string;
  detail: string;
  cor?: string;
  tipo: "todos" | "cargo" | "conta";
}

/**
 * null = inherit. It is the explicit state of someone who has no exception.
 */
const VALUES: (PermissionValue | null)[] = [null, "permitir", "negar"];
const APPEARANCE = {
  herdar: { labelKey: "rooms.permissions.valueInherit", icon: "↺" },
  permitir: { labelKey: "rooms.permissions.valueAllow", icon: "✓" },
  negar: { labelKey: "rooms.permissions.valueDeny", icon: "✕" },
} as const;

const ALL_TARGET: PermissionTarget = {
  id: TARGET_ALL,
  nome: "@todos",
  detail: "",
  tipo: "todos",
};

function TargetButton({
  alvo,
  ativo,
  temExcecao,
  aoSelecionar,
}: {
  alvo: PermissionTarget;
  ativo: boolean;
  temExcecao: boolean;
  aoSelecionar: () => void;
}) {
  const { t } = useTranslation();
  const detail =
    alvo.tipo === "todos"
      ? t("rooms.permissions.targetDefault")
      : alvo.detail;
  return (
    <button
      type="button"
      role="option"
      aria-selected={ativo}
      className={`room-permissions__target${ativo ? " is-active" : ""}`}
      data-testid={`alvo-${alvo.id}`}
      onClick={aoSelecionar}
    >
      <span
        className={`room-permissions__badge${alvo.tipo === "todos" ? " is-everyone" : ""}`}
        style={alvo.cor ? { backgroundColor: alvo.cor } : undefined}
        aria-hidden="true"
      >
        {alvo.tipo === "todos" ? "@" : alvo.nome.slice(0, 1).toUpperCase()}
      </span>
      <span className="room-permissions__name">{alvo.nome}</span>
      <span className="room-permissions__type">{detail}</span>
      {temExcecao && (
        <span
          className="room-permissions__brand"
          aria-label={t("rooms.permissions.hasException")}
        >
          •
        </span>
      )}
    </button>
  );
}

/**
 * Permissions for a room, Discord style: you choose who (@todos, one
 * role or an account) and what he can do there. No choice, inherit the default
 * of the room — which is open.
 *
 * The same screen works for the group: its exceptions apply to the rooms that
 * they chose to inherit, and the exceptions in the room always win over those in the group.
 */
export function RoomPermissionsModal({ code, group = null, onClose }: Props) {
  const { t } = useTranslation();
  const openTarget = useRoomPermissions((state) => state.target);
  const permanent = useRoomPermissions((state) => state.permanent);
  const inheritsGroup = useRoomPermissions((state) => state.inheritsGroup);
  const roomGroup = useRoomPermissions((state) => state.group);
  const loading = useRoomPermissions((state) => state.loading);
  const saving = useRoomPermissions((state) => state.saving);
  const error = useRoomPermissions((state) => state.error);
  const permissions = useRoomPermissions((state) => state.permissions);
  const catalog = useRoomPermissions((state) => state.catalog);
  const roomItem = useCall((state) =>
    state.rooms.find((item) => item.code === code),
  );
  const vpnAvailable = useCall((state) => state.vpnAvailable);
  const roomType = roomItem?.tipo ?? "voz";
  const [vpnActive, setVpnActive] = useState(false);
  const [vpnCapacity, setVpnCapacity] = useState(8);
  const roles = useRoomPermissions((state) => state.roles);
  const members = useRoomPermissions((state) => state.members);
  const [alvo, setAlvo] = useState<string>(TARGET_ALL);
  const [busca, setBusca] = useState("");
  const vpn = roomItem?.vpn;
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const editingGroup = Boolean(group);
  const identity = group ? `group:${group.id}` : code ? `sala:${code}` : null;
  const openType = group ? "group" : ("room" as const);
  const open = Boolean(
    identity &&
      openTarget &&
      openTarget.type === openType &&
      openTarget.id === (group ? group.id : code),
  );

  useEffect(() => {
    if (!identity) return;
    setAlvo(TARGET_ALL);
    setBusca("");
    setConfirmingDelete(false);
    if (group) openGroupPermissions(group.id, group.nome);
    else if (code) openRoomPermissions(code);
    return () => closeRoomPermissions();
    // The identity summarizes what changes the screen: room/group and the id of the turn.
  }, [identity]);

  useEffect(() => {
    setVpnActive(Boolean(vpn?.ativo));
    setVpnCapacity(vpn?.capacidade || 8);
  }, [vpn?.ativo, vpn?.capacidade, code]);

  const term = busca.trim().toLowerCase();
  const visibleRoles = useMemo(
    () =>
      roles.filter(
        (role) =>
          !term ||
          roleDisplayName(role, t).toLowerCase().includes(term),
      ),
    [roles, term, t],
  );
  const visibleMembers = useMemo(
    () => members.filter((member) => !term || member.userName.toLowerCase().includes(term)),
    [members, term],
  );

  const allTargets = useMemo<PermissionTarget[]>(
    () => [
      ALL_TARGET,
      ...roles.map((role) => ({
        id: roleTarget(role.id),
        nome: roleDisplayName(role, t),
        detail: t("rooms.permissions.targetRole"),
        cor: role.color,
        tipo: "cargo" as const,
      })),
      ...members.map((member) => ({
        id: accountTarget(member.accountId),
        nome: member.userName,
        detail: member.owner
          ? t("rooms.permissions.targetOwner")
          : t("rooms.permissions.targetAccount"),
        tipo: "conta" as const,
      })),
    ],
    [roles, members, t],
  );

  const selected = allTargets.find((item) => item.id === alvo) ?? ALL_TARGET;
  // The server sends the catalog with texts in Portuguese (old contract).
  // When the key is known, the text leaves the client's locale.
  const keys = useMemo(() => {
    const byKey = new Map(
      ROOM_PERMISSION_CATALOG.map((item) => [item.key, item] as const),
    );
    return (catalog.length > 0 ? catalog : ROOM_PERMISSION_CATALOG)
      // A text room has no call: voice keys would be choices without effect. The group
      // screen keeps the whole catalog because its rooms may be of both kinds.
      .filter(
        (item) =>
          Boolean(group) ||
          roomType !== "texto" ||
          (item.category ?? byKey.get(item.key)?.category) !== "voz",
      )
      .map((item) => {
        const client = byKey.get(item.key);
        return {
          key: item.key,
          label: client?.labelKey ? t(client.labelKey) : item.label,
          description: client?.descriptionKey
            ? t(client.descriptionKey)
            : item.description,
          category:
            item.category ?? client?.category ?? ("geral" as const),
        };
      });
  }, [catalog, t, group, roomType]);
  const groups = useMemo(() => {
    const ordem = ["geral", "texto", "voz"] as const;
    return ordem
      .map((category) => ({
        category,
        items: keys.filter((item) => item.category === category),
      }))
      .filter((item) => item.items.length > 0);
  }, [keys]);
  const exceptionCount = Object.keys(permissions?.[alvo] ?? {}).length;
  // It only makes sense to complain about a search without results: server without roles (mode
  // local) only shows @todos, and that is "nothing found".
  const nothingFound =
    Boolean(term) && visibleRoles.length === 0 && visibleMembers.length === 0;

  /**
 * Send the change to the room or group, depending on the open screen.
 */
  const applyPermission = (key: RoomPermission, value: PermissionValue | null) => {
    if (group) setGroupPermission(group.id, alvo, key, value);
    else if (code) setRoomPermission(code, alvo, key, value);
  };

  /**
 * What the group decides for the chosen target — only when the room inherits.
 */
  const fromGroup = (key: RoomPermission): PermissionValue | undefined =>
    !editingGroup && inheritsGroup ? roomGroup?.permissions?.[alvo]?.[key] : undefined;

  return (
    <Modal
      title={
        editingGroup
          ? t("rooms.permissions.titleGroup")
          : t("rooms.permissions.titleRoom")
      }
      eyebrow={editingGroup ? group?.nome : code ?? undefined}
      description={
        editingGroup
          ? t("rooms.permissions.descriptionGroup")
          : t("rooms.permissions.descriptionRoom")
      }
      open={open}
      onClose={onClose}
      testId="room-permissions-modal"
      className="room-permissions-modal"
      footer={
        code && !editingGroup ? (
          permanent ? (
            <span className="room-permissions__footer-note" data-testid="permanent-room">
              {t("rooms.permissions.permanent")}
            </span>
          ) : confirmingDelete ? (
            <>
              <span className="room-permissions__footer-note">
                {t("rooms.permissions.deleteConfirm")}
              </span>
              <button
                type="button"
                className="secondary-button danger"
                data-testid="room-delete-message-confirm"
                onClick={() => deleteRoom(code)}
              >
                {t("rooms.permissions.deleteForever")}
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => setConfirmingDelete(false)}
              >
                {t("common.cancel")}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="secondary-button danger"
              data-testid="room-delete-message"
              onClick={() => setConfirmingDelete(true)}
            >
              {t("rooms.permissions.delete")}
            </button>
          )
        ) : undefined
      }
    >
      {error && (
        <p className="roles__error" role="alert" data-testid="room-permissions-error">
          {error}
        </p>
      )}

      {!editingGroup && !loading && (
        <section
          className="room-permissions__inheritance"
          aria-label={t("rooms.permissions.inheritAria")}
        >
          {roomGroup ? (
            <>
              <button
                type="button"
                role="switch"
                aria-checked={inheritsGroup}
                aria-label={t("rooms.permissions.inherit", {
                  grupo: roomGroup.name,
                })}
                className={`room-permissions__switch${inheritsGroup ? " is-ligado" : ""}`}
                data-testid="room-inherit-group"
                disabled={saving}
                onClick={() => code && setRoomInheritance(code, !inheritsGroup)}
              >
                <span aria-hidden="true" />
              </button>
              <span className="room-permissions__inheritance-text">
                <strong>
                  <Trans
                    i18nKey="rooms.permissions.inheritTitle"
                    values={{ grupo: roomGroup.name }}
                    components={{ b: <b /> }}
                  />
                </strong>
                <small>
                  {inheritsGroup
                    ? t("rooms.permissions.inheritOn")
                    : t("rooms.permissions.inheritOff")}
                </small>
              </span>
              <span
                className={`room-permissions__inheritance-badge${inheritsGroup ? " is-active" : ""}`}
                data-testid="inheritance-state"
              >
                {inheritsGroup
                  ? t("rooms.permissions.inheriting")
                  : t("rooms.permissions.separate")}
              </span>
            </>
          ) : (
            <p
              className="room-permissions__inheritance-empty"
              data-testid="no-group-to-inherit"
            >
              {t("rooms.permissions.noGroup")}
            </p>
          )}
        </section>
      )}

      {!editingGroup &&
        roomType === "voz" &&
        vpnAvailable &&
        Boolean(window.vertice?.vpn) &&
        !isMobileDevice() &&
        (roomItem?.podeGerenciarRede || roomItem?.gerenciar) && (
          <section className="room-permissions__network" data-testid="room-network">
            <div className="room-permissions__network-header">
              <div>
                <strong>{t("rooms.permissions.vpnTitle")}</strong>
                <small>{t("rooms.permissions.vpnDescription")}</small>
              </div>
              <span className="room-permissions__network-status">
                {vpn?.ativo
                  ? t("rooms.permissions.vpnConnected", {
                      conectados: vpn.conectados ?? 0,
                      capacidade: vpn.capacidade,
                    })
                  : t("rooms.permissions.vpnOff")}
              </span>
            </div>

            <label className="panel-check">
              <input
                type="checkbox"
                checked={vpnActive}
                data-testid="room-network-active"
                onChange={(event) => setVpnActive(event.target.checked)}
              />
              <span>
                {t("rooms.permissions.vpnEnable")}
                <small>{t("rooms.permissions.vpnEnableHint")}</small>
              </span>
            </label>

            <div className="room-permissions__network-limit">
              <label htmlFor="limite-rede-sala">
                {t("rooms.permissions.vpnLimit")}
              </label>
              <select
                id="limite-rede-sala"
                className="modal-select"
                data-testid="room-network-limit"
                value={vpnCapacity}
                onChange={(event) =>
                  setVpnCapacity(Number(event.target.value))
                }
              >
                {[2, 3, 4, 5, 6, 7, 8].map((number) => (
                  <option key={number} value={number}>
                    {number}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="primary-button"
                data-testid="save-room-network"
                disabled={saving}
                onClick={() =>
                  code &&
                  setRoomVpn(code, {
                    ativo: vpnActive,
                    capacidade: vpnCapacity,
                  })
                }
              >
                {t("common.save")}
              </button>
            </div>

            <p className="modal-hint">
              {t("rooms.permissions.vpnOnlyDesktop")}
            </p>
          </section>
        )}

      {loading ? (
        <div
          className="room-permissions__loading"
          role="status"
          aria-label={t("rooms.permissions.loading")}
        >
          <span />
          <span />
          <span />
        </div>
      ) : (
        <div className="room-permissions">
          <aside className="room-permissions__targets" data-testid="room-permissions-targets">
            <input
              type="search"
              className="room-permissions__search"
              placeholder={t("rooms.permissions.search")}
              aria-label={t("rooms.permissions.search")}
              value={busca}
              data-testid="room-permissions-search"
              onChange={(event) => setBusca(event.target.value)}
            />
            <div
              className="room-permissions__scroll"
              role="listbox"
              aria-label={t("rooms.permissions.who")}
            >
              <p className="room-permissions__group">
                {t("rooms.permissions.general")}
              </p>
              <TargetButton
                alvo={ALL_TARGET}
                ativo={alvo === ALL_TARGET.id}
                temExcecao={Boolean(permissions?.[ALL_TARGET.id])}
                aoSelecionar={() => setAlvo(ALL_TARGET.id)}
              />

              {visibleRoles.length > 0 && (
                <>
                  <p className="room-permissions__group">
                    {t("rooms.permissions.roles")}{" "}
                    <span>{visibleRoles.length}</span>
                  </p>
                  {visibleRoles.map((role) => {
                    const id = roleTarget(role.id);
                    return (
                      <TargetButton
                        key={id}
                        alvo={{
                          id,
                          nome: roleDisplayName(role, t),
                          detail: t("rooms.permissions.targetRole"),
                          cor: role.color,
                          tipo: "cargo",
                        }}
                        ativo={alvo === id}
                        temExcecao={Boolean(permissions?.[id])}
                        aoSelecionar={() => setAlvo(id)}
                      />
                    );
                  })}
                </>
              )}

              {visibleMembers.length > 0 && (
                <>
                  <p className="room-permissions__group">
                    {t("rooms.permissions.people")}{" "}
                    <span>{visibleMembers.length}</span>
                  </p>
                  {visibleMembers.map((member) => {
                    const id = accountTarget(member.accountId);
                    return (
                      <TargetButton
                        key={id}
                        alvo={{
                          id,
                          nome: member.userName,
                          detail: member.owner
                            ? t("rooms.permissions.targetOwner")
                            : t("rooms.permissions.targetAccount"),
                          tipo: "conta",
                        }}
                        ativo={alvo === id}
                        temExcecao={Boolean(permissions?.[id])}
                        aoSelecionar={() => setAlvo(id)}
                      />
                    );
                  })}
                </>
              )}

              {nothingFound && (
                <p className="room-permissions__empty">
                  {t("rooms.permissions.nothingFound", { busca })}
                </p>
              )}
            </div>
          </aside>

          <section
            className="room-permissions__detail"
            aria-label={t("rooms.room.permissions", {
              nome: selected.nome,
            })}
          >
            <header className="room-permissions__header">
              <span
                className={`room-permissions__avatar${selected.tipo === "todos" ? " is-everyone" : ""}`}
                style={selected.cor ? { backgroundColor: selected.cor } : undefined}
                aria-hidden="true"
              >
                {selected.tipo === "todos"
                  ? "@"
                  : selected.nome.slice(0, 1).toUpperCase()}
              </span>
              <span className="room-permissions__identity">
                <strong>{selected.nome}</strong>
                <small>
                  {selected.tipo === "todos"
                    ? t("rooms.permissions.targetDefault")
                    : selected.detail}
                </small>
              </span>
              <span className="room-permissions__count" data-testid="target-exceptions">
                {exceptionCount === 0
                  ? t("rooms.permissions.noException")
                  : t("rooms.permissions.exceptions", {
                      count: exceptionCount,
                    })}
              </span>
            </header>

            {groups.map(({ category, items }) => (
              <section
                className="room-permissions__group"
                key={category}
                aria-label={t(`rooms.permissions.categories.${category}`)}
              >
                <h4 className="room-permissions__category">
                  {t(`rooms.permissions.categories.${category}`)}
                </h4>
                {items.map((item) => {
              const atual =
                exceptionValue(permissions, alvo, item.key as RoomPermission) ?? null;
              const herdado = fromGroup(item.key);
              return (
                <article className="room-permissions__card" key={item.key}>
                  <div className="room-permissions__card-text">
                    <strong>{item.label}</strong>
                    <small>{item.description}</small>
                    {!atual && herdado && (
                      <small
                        className="room-permissions__inherited"
                        data-testid={`room-permission-${item.key}-do-group`}
                      >
                        {t("rooms.permissions.fromGroup", {
                          valor:
                            herdado === "permitir"
                              ? t("rooms.permissions.allow")
                              : t("rooms.permissions.deny"),
                        })}
                      </small>
                    )}
                  </div>
                  <div
                    className="room-permissions__segment"
                    role="group"
                    aria-label={item.label}
                  >
                    {VALUES.map((value) => {
                      const testKey = value ?? "herdar";
                      const appearance = APPEARANCE[testKey];
                      return (
                        <button
                          key={testKey}
                          type="button"
                          data-valor={testKey}
                          className={atual === value ? "is-active" : ""}
                          aria-pressed={atual === value}
                          disabled={saving}
                          data-testid={`room-permission-${alvo}-${item.key}-${testKey}`}
                          onClick={() => applyPermission(item.key as RoomPermission, value)}
                        >
                          <span aria-hidden="true">{appearance.icon}</span>
                          {t(appearance.labelKey)}
                        </button>
                      );
                    })}
                  </div>
                </article>
              );
                })}
              </section>
            ))}

            <p className="room-permissions__legend">
              <strong>{t("rooms.permissions.legendLabel")}</strong>{" "}
              <Trans
                i18nKey="rooms.permissions.legend"
                components={{ b: <b /> }}
              />
            </p>
          </section>
        </div>
      )}
    </Modal>
  );
}
