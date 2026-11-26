import "./ModerationMenu.css";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { moderateUser } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import type { Permission } from "@/types/roles";

type ModerationAction = "banir" | "mutar" | "ensurdecer";

interface ModerationTarget {
  id?: string;
  accountId?: string;
  name: string;
  tag: string;
  online: boolean;
  serverMuted: boolean;
  serverDeafened: boolean;
  x: number;
  y: number;
}

const attribute = (element: Element, name: string) =>
  element.getAttribute(`data-target-${name}`) ?? "";

const allowed = (
  profile: ReturnType<typeof useCall.getState>["profile"],
  key: Permission,
): boolean =>
  Boolean(
    profile?.owner ||
      profile?.permissions.includes("administrador") ||
      profile?.permissions.includes(key),
  );

/**
 * Right-click menu on a participant: ban by IP (and erase what they did), server mute
 * and server deafen. It works by delegation: any element with `data-moderation` is a
 * target, so the sidebar, the voice stage and the channel people list share it.
 */
export function ModerationMenu() {
  const { t } = useTranslation();
  const [target, setTarget] = useState<ModerationTarget | null>(null);

  useEffect(() => {
    const openMenu = (event: MouseEvent) => {
      const element = (event.target as HTMLElement | null)?.closest(
        "[data-moderation]",
      );
      if (!element) return;
      if (attribute(element, "self") === "1") return;
      if (attribute(element, "bot") === "1") return;

      const { profile, name } = useCall.getState();
      const accountId = attribute(element, "account-id") || undefined;
      const targetName = attribute(element, "name");
      if (!targetName) return;
      if (accountId && accountId === profile?.id) return;
      if (!accountId && targetName === name) return;

      const canDoAny =
        allowed(profile, "banir_membros") ||
        allowed(profile, "silenciar_membros") ||
        allowed(profile, "ensurdecer_membros");
      if (!canDoAny) return;

      event.preventDefault();
      setTarget({
        id: attribute(element, "id") || undefined,
        accountId,
        name: targetName,
        tag: attribute(element, "tag") || targetName,
        online: attribute(element, "online") !== "0",
        serverMuted: attribute(element, "server-muted") === "1",
        serverDeafened: attribute(element, "server-deafened") === "1",
        x: event.clientX,
        y: event.clientY,
      });
    };
    document.addEventListener("contextmenu", openMenu);
    return () => document.removeEventListener("contextmenu", openMenu);
  }, []);

  useEffect(() => {
    if (!target) return;
    const close = () => setTarget(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("scroll", close, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("scroll", close, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [target]);

  const profile = useCall((state) => state.profile);
  const items = useMemo(() => {
    if (!target) return [];
    const list: {
      action: ModerationAction;
      label: string;
      value?: boolean;
      targetType?: "ip" | "tag";
      confirmation?: string;
      permission: Permission;
      danger?: boolean;
    }[] = [];
    if (allowed(profile, "banir_membros")) {
      list.push({
        action: "banir",
        targetType: "ip",
        label: t("moderation.banIp"),
        confirmation: t("moderation.confirmBanIp", { nome: target.name }),
        permission: "banir_membros",
        danger: true,
      });
      list.push({
        action: "banir",
        targetType: "tag",
        label: t("moderation.banTag", { tag: target.tag }),
        confirmation: t("moderation.confirmBanTag", { tag: target.tag }),
        permission: "banir_membros",
        danger: true,
      });
    }
    if (allowed(profile, "silenciar_membros"))
      list.push({
        action: "mutar",
        label: target.serverMuted
          ? t("moderation.unmute")
          : t("moderation.mute"),
        value: !target.serverMuted,
        permission: "silenciar_membros",
      });
    if (allowed(profile, "ensurdecer_membros"))
      list.push({
        action: "ensurdecer",
        label: target.serverDeafened
          ? t("moderation.undeafen")
          : t("moderation.deafen"),
        value: !target.serverDeafened,
        permission: "ensurdecer_membros",
      });
    return list;
  }, [target, profile, t]);

  if (!target) return null;
  const width = 230;
  const height = 44 + items.length * 38;
  const left = Math.max(8, Math.min(target.x, window.innerWidth - width - 8));
  const top = Math.max(8, Math.min(target.y, window.innerHeight - height - 8));

  const choose = (item: (typeof items)[number]) => {
    const banByTag = item.action === "banir" && item.targetType === "tag";
    if (!target.online && !banByTag) return;
    if (item.confirmation && !window.confirm(item.confirmation)) return;
    moderateUser(
      item.action,
      {
        id: target.id,
        accountId: target.accountId,
        nome: target.name,
        tag: target.tag,
      },
      item.value,
      undefined,
      item.targetType,
    );
    setTarget(null);
  };

  return createPortal(
    <div
      className="moderation-menu"
      role="menu"
      aria-label={t("moderation.menu", { nome: target.name })}
      data-testid="moderation-menu"
      style={{ left, top, width }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <header>
        <strong>{target.name}</strong>
        {!target.online && <small>{t("moderation.offline")}</small>}
      </header>
      {items.map((item) => (
        <button
          key={`${item.action}:${item.targetType ?? ""}`}
          type="button"
          role="menuitem"
          className={item.danger ? "is-danger" : ""}
          disabled={
            !target.online &&
            !(item.action === "banir" && item.targetType === "tag")
          }
          data-testid={`moderacao-${item.action}${item.targetType ? `-${item.targetType}` : ""}`}
          onClick={() => choose(item)}
        >
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}
