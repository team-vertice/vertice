import "./UserCard.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { UserAvatar } from "@/components/UserAvatar";
import { SELF, useSpeaking } from "@/hooks/useSpeaking";
import { RoleBadge } from "@/features/roles/RoleBadge";
import {
  assignRole,
  listMembers,
  listRoles,
  removeRoleFrom,
} from "@/lib/roles/client";
import { useCall } from "@/stores/call";
import { useRoles } from "@/stores/roles";
import type { RoleSummary } from "@/types/roles";

interface OpenProfile {
  name: string;
  userName: string;
  accountId: string;
  avatar: string;
  avatarMime: string;
  roles: RoleSummary[];
  role: RoleSummary | null;
  owner: boolean;
  bot: boolean;
  rect: DOMRect;
}

const attributeValue = (element: Element, name: string) =>
  element.getAttribute(`data-profile-${name}`) ?? "";

function readRoles(raw: string): RoleSummary[] {
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((item) => item && typeof item.name === "string")
      : [];
  } catch {
    return [];
  }
}

function readRole(raw: string): RoleSummary | null {
  try {
    const parsed = JSON.parse(raw || "null");
    return parsed && typeof parsed.name === "string" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Small floating profile card: big avatar, display name and roles. Opens when a
 * participant anywhere is clicked and closes when the click goes outside.
 */
export function UserCard() {
  const { t } = useTranslation();
  const [openProfile, setOpenProfile] = useState<OpenProfile | null>(null);
  const [rolesMenu, setRolesMenu] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    const openCard = (event: MouseEvent) => {
      const ignoreUntil = Number(
        document.documentElement.dataset.ignoreProfile ?? 0,
      );
      if (ignoreUntil && Date.now() - ignoreUntil < 400) {
        delete document.documentElement.dataset.ignoreProfile;
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, a, input, textarea, select")) return;
      const element = target?.closest("[data-profile-user-name]");
      if (!element) return;
      const rect = element.getBoundingClientRect();
      setOpenProfile({
        name: attributeValue(element, "name"),
        userName: attributeValue(element, "user-name"),
        accountId: attributeValue(element, "account-id"),
        avatar: attributeValue(element, "avatar"),
        avatarMime: attributeValue(element, "avatar-mime"),
        roles: readRoles(attributeValue(element, "roles")),
        role: readRole(attributeValue(element, "role")),
        owner: attributeValue(element, "owner") === "1",
        bot: attributeValue(element, "bot") === "1",
        rect,
      });
      setRolesMenu(false);
    };
    document.addEventListener("click", openCard);
    return () => document.removeEventListener("click", openCard);
  }, []);

  useEffect(() => {
    if (!openProfile) return;
    const closeOutside = (event: PointerEvent) => {
      if (card.current?.contains(event.target as Node)) return;
      setOpenProfile(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenProfile(null);
    };
    const onResize = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    const onScroll = (event: Event) => {
      if (card.current?.contains(event.target as Node)) return;
      setOpenProfile(null);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [openProfile]);

  const profile = useCall((state) => state.profile);
  const participants = useCall((state) => state.participants);
  const speaking = useSpeaking();
  const systemRoles = useRoles((state) => state.roles);
  const members = useRoles((state) => state.members);
  const myMaxRole = useRoles((state) => state.myMaxRole);
  const savingRole = useRoles((state) => state.saving);
  const roleError = useRoles((state) => state.error);
  const canManage = Boolean(
    profile?.owner ||
      profile?.permissions.includes("administrador") ||
      profile?.permissions.includes("gerenciar_membros"),
  );
  const currentRoles = useMemo(() => {
    if (!openProfile) return [];
    const updatedRoles = members.find(
      (member) => member.accountId === openProfile.accountId,
    )?.roles;
    return updatedRoles ?? openProfile.roles;
  }, [openProfile, members]);
  const shownRoles = useMemo(() => {
    if (!openProfile) return [];
    const list = [...currentRoles];
    if (
      openProfile.role?.owner &&
      !list.some((role) => "owner" in role && role.owner)
    )
      list.unshift(openProfile.role);
    return list;
  }, [openProfile, currentRoles]);
  const roleOptions = useMemo(() => {
    const currentIds = new Set(currentRoles.map((role) => role.id));
    return systemRoles.filter(
      (role) =>
        !currentIds.has(role.id) &&
        (profile?.owner || myMaxRole === 0 || role.position < myMaxRole),
    );
  }, [systemRoles, currentRoles, profile?.owner, myMaxRole]);

  useEffect(() => {
    if (!openProfile || !canManage || openProfile.bot || !openProfile.accountId) return;
    // The card edits roles: keep the member list fresh for this account so the
    // badges reflect removals/additions.
    listMembers();
  }, [openProfile, canManage]);

  if (!openProfile) return null;

  const selfName = profile?.displayName ?? profile?.userName ?? "";
  const isSelf =
    Boolean(profile?.id && openProfile.accountId === profile.id) ||
    (!openProfile.accountId && openProfile.name === selfName);
  const participant = participants.find(
    (person) =>
      (openProfile.accountId && person.accountId === openProfile.accountId) ||
      (openProfile.userName && person.userName === openProfile.userName) ||
      person.name === openProfile.name,
  );
  const profileSpeaking = isSelf
    ? speaking.has(SELF)
    : Boolean(participant && speaking.has(participant.id));

  const MARGIN = 12;
  // 1/3 narrower than the original 280px card.
  const width = Math.min(187, viewport.width - MARGIN * 2);
  const height = 190;
  let left: number;
  if (viewport.width < 560) {
    left = Math.max(MARGIN, (viewport.width - width) / 2);
  } else if (openProfile.rect.right + MARGIN + width <= viewport.width) {
    left = openProfile.rect.right + MARGIN;
  } else {
    left = Math.max(MARGIN, openProfile.rect.left - width - MARGIN);
  }
  const top = Math.max(
    MARGIN,
    Math.min(openProfile.rect.top, viewport.height - height - MARGIN),
  );
  const menuAbove = top + height + 240 > viewport.height;

  return createPortal(
    <aside
      ref={card}
      className="user-card"
      role="dialog"
      aria-label={t("profile.cardAria", { nome: openProfile.name })}
      data-testid="user-card"
      style={{ left, top, width }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <UserAvatar
        name={openProfile.name}
        avatar={openProfile.avatar}
        avatarMime={openProfile.avatarMime}
        speaking={profileSpeaking}
        className="user-card__avatar"
      />
      <strong className="user-card__name">
        {openProfile.name}
        {openProfile.bot && <small className="user-card__bot">BOT</small>}
      </strong>
      <div className="user-card__roles">
        {shownRoles.length > 0 ? (
          shownRoles.map((role, index) => (
            <span
              className="user-card__badge"
              key={`${role.id ?? role.name}:${index}`}
            >
              {canManage &&
                !openProfile.bot &&
                openProfile.accountId &&
                role.id &&
                !("owner" in role && role.owner) &&
                openProfile.accountId !== profile?.id && (
                  <button
                    type="button"
                    className="user-card__remove"
                    title={t("profile.removeRole", { nome: role.name })}
                    aria-label={t("profile.removeRole", { nome: role.name })}
                    data-testid={`remove-role-${role.id}`}
                    onClick={() =>
                      removeRoleFrom(openProfile.accountId, role.id as string)
                    }
                  >
                    ×
                  </button>
                )}
              <RoleBadge role={role} small />
            </span>
          ))
        ) : (
          <span className="user-card__empty">{t("roles.noRole")}</span>
        )}
        {canManage && !openProfile.bot && openProfile.accountId && (
          <span className="user-card__add">
            <button
              type="button"
              className="user-card__add-button"
              title={t("profile.addRole")}
              aria-label={t("profile.addRole")}
              aria-expanded={rolesMenu}
              data-testid="add-role"
              onClick={() => {
                if (!rolesMenu) {
                  useRoles.getState().setError(null);
                  if (!systemRoles.length) listRoles();
                  listMembers();
                }
                setRolesMenu((openMenu) => !openMenu);
              }}
            >
              +
            </button>
            {rolesMenu && (
              <div
                className={`user-card__role-menu${menuAbove ? " is-above" : ""}`}
                role="menu"
                aria-label={t("profile.chooseRole")}
              >
                {roleOptions.length > 0 ? (
                  roleOptions.map((role) => (
                    <button
                      key={role.id}
                      type="button"
                      role="menuitem"
                      disabled={savingRole}
                      onClick={() => assignRole(openProfile.accountId, role.id)}
                    >
                      <RoleBadge role={role} small />
                    </button>
                  ))
                ) : (
                  <span className="user-card__empty">
                    {systemRoles.length
                      ? t("profile.noRolesToAdd")
                      : t("profile.loadingRoles")}
                  </span>
                )}
                {roleError && (
                  <span className="user-card__error">{roleError}</span>
                )}
              </div>
            )}
          </span>
        )}
      </div>
      {roleError && !rolesMenu && (
        <span className="user-card__error">{roleError}</span>
      )}
    </aside>,
    document.body,
  );
}
