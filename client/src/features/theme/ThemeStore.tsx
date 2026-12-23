import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { previewSound } from "@/lib/audio/notices";
import {
  BUILTIN_SOUND_PACK,
  BUILTIN_THEME_CATALOG,
  DEFAULT_PALETTE,
} from "@/lib/theme/presets";
import { normalizeLanguage } from "@/i18n/languages";
import { themeChoices } from "@/lib/theme/variants";
import { useTheme } from "@/stores/theme";
import { useCall } from "@/stores/call";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { centralUrl } from "@/lib/accounts/central";
import { isOfficialServer } from "@/lib/server-identity";
import { serverHttpAddress } from "@/lib/signaling/client";
import {
  SOUND_SLOTS,
  type SoundPack,
  type Theme,
} from "@/types/theme";
import {
  AdvancedThemeEditor,
  useAdvancedThemeCopy,
} from "./AdvancedThemeEditor";
import { ThemeEditor } from "./ThemeEditor";
import { SoundPackEditor } from "./SoundPackEditor";
import { ThemePreview } from "./ThemePreview";
import "./theme.css";

const VSCODE_EXTENSION_DOWNLOAD_URL =
  "https://github.com/team-vertice/vertice-releases/releases/latest/download/vertice-themes-1.0.0.vsix";

type Tab = "mine" | "official" | "account" | "server" | "packs" | "presets";

type Notice = { kind: "busy" | "ok" | "error"; text: string };

function uniqueById<T extends { id: string }>(...lists: T[][]): T[] {
  const byId = new Map<string, T>();
  for (const list of lists)
    for (const item of list) if (!byId.has(item.id)) byId.set(item.id, item);
  return [...byId.values()];
}

function originLabel(origin: Theme["origin"], t: (key: string) => string): string {
  switch (origin) {
    case "builtin":
      return t("theme.store.originBuiltin");
    case "account":
      return t("theme.store.originAccount");
    case "official":
      return t("theme.store.originOfficial");
    case "server-event":
      return t("theme.store.originServer");
    case "local-host":
      return t("theme.store.originLocalHost");
    default:
      return t("theme.store.originDevice");
  }
}

function ThemeCard({
  theme,
  title = theme.name,
  variantPicker,
  active,
  busy,
  onApply,
  onEdit,
  onAdvanced,
  onOpenCode,
  onDuplicate,
  onDelete,
  onUpload,
  onMoveToAccount,
  onCopyToDevice,
  onMoveToDevice,
  onRemoveAccount,
  onPublish,
  onUnpublish,
  onExport,
  accountLinked,
}: {
  theme: Theme;
  title?: string;
  variantPicker?: ReactNode;
  active: boolean;
  busy?: boolean;
  onApply: () => void;
  onEdit?: () => void;
  onAdvanced?: () => void;
  onOpenCode?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  onUpload?: () => void;
  onMoveToAccount?: () => void;
  onCopyToDevice?: () => void;
  onMoveToDevice?: () => void;
  onRemoveAccount?: () => void;
  onPublish?: (forced: boolean) => void;
  onUnpublish?: () => void;
  onExport?: () => void;
  accountLinked?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const translate = t as (key: string) => string;
  const advancedLabels = useAdvancedThemeCopy();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<
    { top?: number; bottom?: number; right: number } | null
  >(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!menuOpen) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || menuButtonRef.current?.contains(target))
        return;
      setMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    const closeOnScroll = (event: Event) => {
      if (
        event.type === "scroll" &&
        event.target instanceof Node &&
        menuRef.current?.contains(event.target)
      )
        return;
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape, true);
    document.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnScroll);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape, true);
      document.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeOnScroll);
    };
  }, [menuOpen]);

  const toggleMenu = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const button = menuButtonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const margin = 8;
    const right = Math.max(margin, window.innerWidth - rect.right);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 300 && rect.top > spaceBelow;
    setMenuPosition(
      openUp
        ? { bottom: Math.max(margin, window.innerHeight - rect.top + 6), right }
        : { top: rect.bottom + 6, right },
    );
    setMenuOpen(true);
  };

  const closeMenuAnd = (action: () => void) => {
    setMenuOpen(false);
    action();
  };

  const choose = (action?: () => void) => {
    if (action) closeMenuAnd(action);
  };

  const duplicateInMenu = Boolean(onDuplicate && onEdit);
  const sections: {
    key: string;
    label: string;
    onSelect: () => void;
    danger?: boolean;
  }[][] = [
    [
      ...(onAdvanced
        ? [{ key: "advanced", label: advancedLabels.title, onSelect: onAdvanced }]
        : []),
      ...(duplicateInMenu && onDuplicate
        ? [{ key: "duplicate", label: t("theme.store.duplicate"), onSelect: onDuplicate }]
        : []),
    ],
    [
      ...(onUpload
        ? [
            {
              key: "upload",
              label: t(accountLinked ? "theme.store.updateAccount" : "theme.account.send"),
              onSelect: onUpload,
            },
          ]
        : []),
      ...(onMoveToAccount
        ? [{ key: "move-account", label: t("theme.store.moveToAccount"), onSelect: onMoveToAccount }]
        : []),
      ...(onCopyToDevice
        ? [{ key: "copy-device", label: t("theme.store.copyToDevice"), onSelect: onCopyToDevice }]
        : []),
      ...(onMoveToDevice
        ? [{ key: "move-device", label: t("theme.store.moveToDevice"), onSelect: onMoveToDevice }]
        : []),
      ...(onRemoveAccount
        ? [{ key: "remove-account", label: t("theme.account.remove"), onSelect: onRemoveAccount }]
        : []),
      ...(onPublish
        ? [
            { key: "publish", label: t("theme.host.publish"), onSelect: () => onPublish(false) },
            { key: "publish-force", label: t("theme.host.force"), onSelect: () => onPublish(true) },
          ]
        : []),
      ...(onUnpublish
        ? [{ key: "unpublish", label: t("theme.host.unpublish"), onSelect: onUnpublish }]
        : []),
      ...(onExport
        ? [{ key: "export", label: t("theme.store.export"), onSelect: onExport }]
        : []),
    ],
    [
      ...(onDelete
        ? [
            {
              key: "delete",
              label: t("theme.store.delete"),
              onSelect: onDelete,
              danger: true,
            },
          ]
        : []),
    ],
  ].filter((section) => section.length > 0);
  const menuItems = sections.flatMap((section, sectionIndex) =>
    section.map((item, index) => ({
      ...item,
      dividerBefore: sectionIndex > 0 && index === 0,
    })),
  );
  const hasMenu = menuItems.length > 0;
  const palette = { ...DEFAULT_PALETTE, ...(theme.palette ?? {}) };
  const until =
    theme.endsAt && theme.endsAt > Date.now()
      ? new Intl.DateTimeFormat(i18n.language, { dateStyle: "short" }).format(
          new Date(theme.endsAt),
        )
      : null;
  return (
    <article className={`theme-card${active ? " is-active" : ""}`}>
      {onOpenCode && (
        <button
          type="button"
          className="theme-card__vscode"
          disabled={busy}
          aria-label={t("theme.store.openInVsCode")}
          title={t("theme.store.openInVsCode")}
          onClick={onOpenCode}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path
              fill="currentColor"
              d="M23.15 2.587 18.21.216a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 7.261A1 1 0 0 0 .326 8.74L3.899 12 .326 15.26a1 1 0 0 0 .001 1.479L1.65 17.94a.999.999 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.492 1.492 0 0 0 1.704.29l4.942-2.371a1.499 1.499 0 0 0 .849-1.35V3.936a1.5 1.5 0 0 0-.849-1.349zm-5.146 14.695L10.677 12l7.327-5.282v10.564z"
            />
          </svg>
        </button>
      )}
      <ThemePreview theme={theme} className="theme-preview--card" />
      <div className="theme-card__body">
        <div className="theme-card__title">
          <strong>{title}</strong>
          {active && <span className="theme-badge is-on">{t("theme.store.active")}</span>}
        </div>
        <div className="theme-card__badges">
          <span className="theme-badge">{originLabel(theme.origin, translate)}</span>
          {theme.forced && (
            <span className="theme-badge is-forced">{t("theme.store.forced")}</span>
          )}
          {until && (
            <span className="theme-badge">
              {t("theme.store.until", { date: until })}
            </span>
          )}
          {theme.sync?.state === "synced" && (
            <span className="theme-badge is-synced">{t("theme.store.synced")}</span>
          )}
          {theme.sync?.state === "downloaded" && (
            <span className="theme-badge">{t("theme.store.downloaded")}</span>
          )}
          {theme.sync?.state === "local" && (
            <span className="theme-badge">{t("theme.store.localOnly")}</span>
          )}
          {theme.sync?.state === "dirty" && (
            <span className="theme-badge is-forced">{t("theme.store.pending")}</span>
          )}
          {accountLinked && (
            <span className="theme-badge is-synced">
              {t("theme.store.inAccount")}
            </span>
          )}
          {theme.published && (
            <span className="theme-badge">{t("theme.store.published")}</span>
          )}
        </div>
        <div className="theme-swatches" aria-hidden="true">
          {[palette.accent, palette.ink, palette.panel, palette.canvas].map(
            (color, index) => (
              <span key={index} style={{ backgroundColor: color }} />
            ),
          )}
        </div>
        {variantPicker}
        <div className="theme-card__actions">
          <button
            type="button"
            className="theme-button theme-button--primary"
            disabled={busy}
            onClick={onApply}
          >
            {active ? t("theme.store.applied") : t("theme.store.apply")}
          </button>
          {onEdit && (
            <button
              type="button"
              className="theme-button"
              disabled={busy}
              onClick={onEdit}
            >
              {t("theme.store.edit")}
            </button>
          )}
          {!onEdit && onDuplicate && (
            <button
              type="button"
              className="theme-button"
              disabled={busy}
              onClick={onDuplicate}
            >
              {t("theme.store.duplicate")}
            </button>
          )}
          {hasMenu && (
            <button
              ref={menuButtonRef}
              type="button"
              className="theme-button theme-more-button"
              aria-label={t("theme.store.moreActions")}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? menuId : undefined}
              title={t("theme.store.moreActions")}
              disabled={busy}
              onClick={toggleMenu}
            >
              ⋯
            </button>
          )}
        </div>
      </div>
      {menuOpen &&
        menuPosition &&
        hasMenu &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            className="theme-menu"
            role="menu"
            aria-label={t("theme.store.moreActions")}
            style={menuPosition}
          >
            {menuItems.map((item) => (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                className={`theme-menu__item${
                  item.dividerBefore ? " has-divider" : ""
                }${item.danger ? " is-danger" : ""}`}
                disabled={busy}
                onClick={() => choose(item.onSelect)}
              >
                {item.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </article>
  );
}

function PresetThemeCard({
  base,
  activeId,
  busy,
  onApply,
  onDuplicate,
}: {
  base: Theme;
  activeId: string;
  busy: boolean;
  onApply: (id: string) => void;
  onDuplicate: (theme: Theme) => void;
}) {
  const { i18n } = useTranslation();
  const language =
    normalizeLanguage(i18n.resolvedLanguage ?? i18n.language) ?? "pt";
  const choices = themeChoices(base, language);
  const [selection, setSelection] = useState<string>();
  const selected =
    choices.find(({ theme }) => theme.id === (selection ?? activeId)) ??
    choices[0]!;
  const title = { pt: "Variante", en: "Variant", es: "Variante" }[language];
  return (
    <ThemeCard
      theme={selected.theme}
      title={base.name}
      active={activeId === selected.theme.id}
      busy={busy}
      onApply={() => onApply(selected.theme.id)}
      onDuplicate={() => onDuplicate(selected.theme)}
      variantPicker={choices.length > 1 && (
        <label className="theme-variant-picker">
          <span>{title}</span>
          <select
            aria-label={`${base.name} · ${title}`}
            disabled={busy}
            value={selected.theme.id}
            onChange={(event) => setSelection(event.target.value)}
          >
            {choices.map(({ theme, label }) => (
              <option value={theme.id} key={theme.id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
    />
  );
}

function PackCard({
  pack,
  selected,
  busy,
  onUse,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  pack: SoundPack;
  selected: boolean;
  busy?: boolean;
  onUse: () => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
}) {
  const { t } = useTranslation();
  const translate = t as (key: string) => string;
  return (
    <article className={`theme-pack${selected ? " is-active" : ""}`}>
      <div className="theme-pack__head">
        <div>
          <strong>{pack.name}</strong>
          <div className="theme-card__badges">
            <span className="theme-badge">
              {pack.origin === "builtin"
                ? t("theme.store.originBuiltin")
                : pack.origin === "server"
                  ? t("theme.store.originServer")
                  : pack.origin === "account"
                    ? t("theme.store.originAccount")
                    : pack.origin === "official"
                      ? t("theme.store.originOfficial")
                      : t("theme.store.originDevice")}
            </span>
            {selected && (
              <span className="theme-badge is-on">{t("theme.store.currentPack")}</span>
            )}
          </div>
        </div>
        <div className="theme-card__actions">
          <button
            type="button"
            className="theme-button"
            disabled={busy}
            onClick={onUse}
          >
            {selected ? t("theme.store.currentPack") : t("theme.store.usePack")}
          </button>
          {onEdit && (
            <button
              type="button"
              className="theme-button"
              disabled={busy}
              onClick={onEdit}
            >
              {t("theme.store.edit")}
            </button>
          )}
          {onDuplicate && (
            <button
              type="button"
              className="theme-button"
              disabled={busy}
              onClick={onDuplicate}
            >
              {t("theme.store.duplicate")}
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className="theme-button theme-button--danger"
              disabled={busy}
              onClick={onDelete}
            >
              {t("theme.store.delete")}
            </button>
          )}
        </div>
      </div>
      <div className="theme-pack__slots">
        {SOUND_SLOTS.map((slot) => (
          <button
            key={slot}
            type="button"
            className="theme-pack__slot"
            title={`${translate(`theme.slots.${slot}`)} · ${t("theme.store.preview")}`}
            onClick={() => void previewSound(slot, pack.slots[slot])}
          >
            <span aria-hidden="true">▶</span>
            {translate(`theme.slots.${slot}`)}
          </button>
        ))}
      </div>
    </article>
  );
}

export function ThemeStore({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("mine");
  const advancedLabels = useAdvancedThemeCopy();
  const [editingAdvanced, setEditingAdvanced] = useState<
    Theme | null | undefined
  >();
  const [editingTheme, setEditingTheme] = useState<Theme | null | undefined>();
  const [editingPack, setEditingPack] = useState<SoundPack | null | undefined>();
  const localThemes = useTheme((state) => state.themes);
  const serverThemes = useTheme((state) => state.serverThemes);
  const accountThemes = useTheme((state) => state.accountThemes);
  const accountLinks = useTheme((state) => state.accountLinks);
  const localPacks = useTheme((state) => state.packs);
  const serverPacks = useTheme((state) => state.serverPacks);
  const officialThemes = useTheme((state) => state.officialThemes);
  const officialPacks = useTheme((state) => state.officialPacks);
  const officialBusy = useTheme((state) => state.officialBusy);
  const officialError = useTheme((state) => state.officialError);
  const activeId = useTheme((state) => state.activeId);
  const selectedPackId = useTheme((state) => state.selectedPackId);
  const forced = useTheme((state) => state.forced);
  const applyTheme = useTheme((state) => state.applyTheme);
  const deleteTheme = useTheme((state) => state.deleteTheme);
  const duplicateTheme = useTheme((state) => state.duplicateTheme);
  const deleteSoundPack = useTheme((state) => state.deleteSoundPack);
  const selectSoundPack = useTheme((state) => state.selectSoundPack);
  const dismissForced = useTheme((state) => state.dismissForced);
  const syncAccount = useTheme((state) => state.syncAccount);
  const loadServerThemes = useTheme((state) => state.loadServerThemes);
  const loadOfficialThemes = useTheme((state) => state.loadOfficialThemes);
  const duplicateOfficialPack = useTheme(
    (state) => state.duplicateOfficialPack,
  );
  const uploadTheme = useTheme((state) => state.uploadTheme);
  const moveThemeToAccount = useTheme((state) => state.moveThemeToAccount);
  const copyAccountThemeToDevice = useTheme(
    (state) => state.copyAccountThemeToDevice,
  );
  const moveAccountThemeToDevice = useTheme(
    (state) => state.moveAccountThemeToDevice,
  );
  const removeThemeFromAccount = useTheme((state) => state.removeThemeFromAccount);
  const exportTheme = useTheme((state) => state.exportTheme);
  const importTheme = useTheme((state) => state.importTheme);
  const publishTheme = useTheme((state) => state.publishTheme);
  const unpublishTheme = useTheme((state) => state.unpublishTheme);
  const accountBusy = useTheme((state) => state.accountBusy);
  const accountId = useCall((state) => state.profile?.id ?? null);
  const modo = useCall((state) => state.mode);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [officialServer, setOfficialServer] = useState(false);
  const [canPublish, setCanPublish] = useState(false);

  useEffect(() => {
    let alive = true;
    const bridge = getDesktopBridge();
    if (!open || modo !== "local" || !bridge?.themes) {
      setCanPublish(false);
      return;
    }
    void bridge
      .servidor()
      .then((server) => {
        if (!alive) return;
        setCanPublish(Boolean(server?.embutido && !server?.configurado));
      })
      .catch(() => {
        if (alive) setCanPublish(false);
      });
    return () => {
      alive = false;
    };
  }, [open, modo]);

  const allPacks = useMemo(
    () =>
      uniqueById(
        localPacks,
        serverPacks,
        ...(officialServer ? [] : [officialPacks]),
        [BUILTIN_SOUND_PACK],
      ),
    [localPacks, serverPacks, officialPacks, officialServer],
  );

  useEffect(() => {
    if (!open) {
      setEditingTheme(undefined);
      setEditingPack(undefined);
      return;
    }
    void loadServerThemes();
    void loadOfficialThemes(true);
    if (modo === "local") {
      setOfficialServer(false);
      return;
    }
    // The build knows its provider. Matching the configured origin avoids a
    // flash of the official tab on the provider's own server even before the
    // signed identity arrives (and works while that server is being upgraded).
    const configured = centralUrl();
    if (configured) {
      try {
        if (
          new URL(configured).origin === new URL(serverHttpAddress()).origin
        ) {
          setOfficialServer(true);
          return;
        }
      } catch {
        /* fall through to the signed identity */
      }
    }
    let cancelled = false;
    void isOfficialServer().then((official) => {
      if (!cancelled) setOfficialServer(official);
    });
    return () => {
      cancelled = true;
    };
  }, [open, loadServerThemes, loadOfficialThemes, modo]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector(".theme-menu"))
        onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Success is transient; errors and the progress line stay until the next action.
  useEffect(() => {
    if (notice?.kind !== "ok") return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const showOfficial =
    !officialServer &&
    (officialThemes.length > 0 || officialPacks.length > 0 || officialBusy);

  useEffect(() => {
    if (tab === "official" && !showOfficial) setTab("mine");
  }, [tab, showOfficial]);

  if (!open) return null;

  const serverThemesForTab = serverThemes;
  const tabs: { id: Tab; label: string }[] = [
    { id: "mine", label: t("theme.tabs.mine") },
    ...(showOfficial
      ? [{ id: "official" as const, label: t("theme.tabs.official") }]
      : []),
    ...(accountId
      ? [{ id: "account" as const, label: t("theme.tabs.account") }]
      : []),
    { id: "server", label: t("theme.tabs.server") },
    { id: "packs", label: t("theme.tabs.packs") },
    { id: "presets", label: t("theme.tabs.presets") },
  ];

  const runAction = async (
    key: string,
    task: () => Promise<unknown>,
    messages: { busy: string; done: string },
  ) => {
    setRunningAction(key);
    setNotice({ kind: "busy", text: messages.busy });
    try {
      await task();
      setNotice({ kind: "ok", text: messages.done });
    } catch (error) {
      const detail = String((error as Error)?.message ?? error ?? "").trim();
      setNotice({
        kind: "error",
        text: detail
          ? `${t("theme.store.actionFailed")} ${detail}`
          : t("theme.store.actionFailed"),
      });
    } finally {
      setRunningAction(null);
    }
  };

  const duplicate = (theme: Theme) => {
    void runAction(
      `duplicate:${theme.id}`,
      () => duplicateTheme(theme.id),
      {
        busy: t("theme.store.duplicating"),
        done: t("theme.store.duplicated"),
      },
    );
  };

  const confirmDeleteTheme = (theme: Theme) => {
    if (!window.confirm(t("theme.store.deleteThemeConfirm", { name: theme.name })))
      return;
    void runAction(`delete:${theme.id}`, () => deleteTheme(theme.id), {
      busy: t("theme.store.deletingTheme"),
      done: t("theme.store.themeDeleted"),
    });
  };

  const download = (theme: Theme) => {
    void runAction(
      `export:${theme.id}`,
      async () => {
        const blob = await exportTheme(theme.id);
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${theme.name.replace(/[^\w .-]+/g, "_")}.zip`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      },
      {
        busy: t("theme.store.exporting"),
        done: t("theme.store.exported"),
      },
    );
  };

  const importFile = (file: File | undefined) => {
    if (!file) return;
    void runAction("import", () => importTheme(file), {
      busy: t("theme.store.importing"),
      done: t("theme.store.imported"),
    });
  };

  const confirmDeletePack = (pack: SoundPack) => {
    if (!window.confirm(t("theme.store.deletePackConfirm", { name: pack.name })))
      return;
    void runAction(`delete-pack:${pack.id}`, () => deleteSoundPack(pack.id), {
      busy: t("theme.store.deletingPack"),
      done: t("theme.store.packDeleted"),
    });
  };

  const sync = () => {
    void runAction(
      "sync",
      async () => {
        await syncAccount();
        const failure = useTheme.getState().accountError;
        if (failure) throw new Error(failure);
      },
      {
        busy: t("theme.account.syncing"),
        done: t("theme.account.synced"),
      },
    );
  };

  return createPortal(
    <div
      className="theme-store-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="theme-store"
        role="dialog"
        aria-modal="true"
        aria-label={t("theme.store.title")}
        data-testid="theme-store"
      >
        <header className="theme-store__header">
          <div>
            <span className="eyebrow">{t("theme.store.eyebrow")}</span>
            <h2>{t("theme.store.title")}</h2>
            <p className="theme-hint">{t("theme.store.subtitle")}</p>
          </div>
          <button
            type="button"
            className="theme-store__icon"
            aria-label={t("theme.common.close")}
            data-testid="theme-store-close"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        {forced && (
          <div className="theme-store__forced">
            <span>{t("theme.store.forcedHint")}</span>
            <button
              type="button"
              className="theme-button"
              onClick={() => dismissForced()}
            >
              {t("theme.store.keepMine")}
            </button>
          </div>
        )}

        {notice && (
          <div
            className={`theme-notice is-${notice.kind}`}
            role={notice.kind === "error" ? "alert" : "status"}
            data-testid="theme-notice"
          >
            <span>{notice.text}</span>
            {notice.kind !== "busy" && (
              <button
                type="button"
                className="theme-notice__close"
                aria-label={t("theme.store.closeNotice")}
                title={t("theme.store.closeNotice")}
                onClick={() => setNotice(null)}
              >
                ×
              </button>
            )}
          </div>
        )}

        <div className="theme-store__vscode" data-testid="theme-store-vscode">
          <span className="theme-store__vscode-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <path
                fill="currentColor"
                d="M23.15 2.587 18.21.216a1.494 1.494 0 0 0-1.705.29l-9.46 8.63-4.12-3.128a.999.999 0 0 0-1.276.057L.327 7.261A1 1 0 0 0 .326 8.74L3.899 12 .326 15.26a1 1 0 0 0 .001 1.479L1.65 17.94a.999.999 0 0 0 1.276.057l4.12-3.128 9.46 8.63a1.492 1.492 0 0 0 1.704.29l4.942-2.371a1.499 1.499 0 0 0 .849-1.35V3.936a1.5 1.5 0 0 0-.849-1.349zm-5.146 14.695L10.677 12l7.327-5.282v10.564z"
              />
            </svg>
          </span>
          <div className="theme-store__vscode-copy">
            <strong>{t("theme.store.vscodeTitle")}</strong>
            <p>{t("theme.store.vscodeHint")}</p>
          </div>
          <a
            className="theme-button theme-button--primary theme-store__vscode-download"
            href={VSCODE_EXTENSION_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="theme-store-vscode-download"
          >
            {t("theme.store.vscodeDownload")}
          </a>
        </div>

        <nav className="theme-store__tabs" role="tablist">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={tab === item.id ? "is-active" : ""}
              data-testid={`theme-tab-${item.id}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="theme-store__body">
          {tab === "mine" && (
            <>
              <div className="theme-store__toolbar">
                <button
                  type="button"
                  className="theme-button theme-button--primary"
                  data-testid="theme-new"
                  onClick={() => setEditingTheme(null)}
                >
                  {t("theme.store.newTheme")}
                </button>
                <button
                  type="button"
                  className="theme-button"
                  data-testid="theme-new-advanced"
                  onClick={() => setEditingAdvanced(null)}
                >
                  {advancedLabels.create}
                </button>
                <label className="theme-button">
                  <input
                    type="file"
                    accept=".zip,.vertice-theme,application/zip,application/vnd.vertice.theme+json"
                    hidden
                    data-testid="theme-import"
                    onChange={(event) => {
                      void importFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                  {runningAction === "import"
                    ? t("theme.store.importing")
                    : t("theme.store.import")}
                </label>
              </div>
              <p className="theme-hint">{t("theme.store.localLibraryHint")}</p>
              {localThemes.length === 0 ? (
                <p className="theme-empty">{t("theme.store.emptyMine")}</p>
              ) : (
                <div className="theme-grid">
                  {localThemes.map((theme) => {
                    const linked = Boolean(accountLinks[theme.id]);
                    return (
                      <ThemeCard
                        key={theme.id}
                        theme={theme}
                        active={activeId === theme.id}
                        busy={runningAction !== null}
                        onApply={() => applyTheme(theme.id)}
                        onEdit={() => setEditingTheme(theme)}
                        onAdvanced={() => setEditingAdvanced(theme)}
                        onOpenCode={() => {
                          void runAction(
                            `vscode:${theme.id}`,
                            async () => {
                              const { openThemeInVsCode } = await import(
                                "@/lib/editor/bridge"
                              );
                              await openThemeInVsCode(theme.id);
                            },
                            {
                              busy: t("theme.store.openingVsCode"),
                              done: t("theme.store.openedVsCode"),
                            },
                          );
                        }}
                        onDuplicate={() => duplicate(theme)}
                        onDelete={() => confirmDeleteTheme(theme)}
                        accountLinked={linked}
                        onUpload={
                          accountId
                            ? () => {
                                void runAction(
                                  `upload:${theme.id}`,
                                  () => uploadTheme(theme.id),
                                  {
                                    busy: linked
                                      ? t("theme.account.updating")
                                      : t("theme.account.uploading"),
                                    done: linked
                                      ? t("theme.account.updated")
                                      : t("theme.account.uploaded"),
                                  },
                                );
                              }
                            : undefined
                        }
                        onMoveToAccount={
                          accountId
                            ? () => {
                                if (
                                  !window.confirm(
                                    t("theme.store.moveToAccountConfirm", {
                                      name: theme.name,
                                    }),
                                  )
                                )
                                  return;
                                void runAction(
                                  `move-account:${theme.id}`,
                                  () => moveThemeToAccount(theme.id),
                                  {
                                    busy: t("theme.account.movingToAccount"),
                                    done: t("theme.account.movedToAccount"),
                                  },
                                );
                              }
                            : undefined
                        }
                        onPublish={
                          canPublish && theme.origin === "device"
                            ? (forced) => {
                                void runAction(
                                  `publish:${theme.id}`,
                                  () => publishTheme(theme.id, forced),
                                  {
                                    busy: t("theme.store.publishing"),
                                    done: t("theme.store.publishedTheme"),
                                  },
                                );
                              }
                            : undefined
                        }
                        onExport={() => download(theme)}
                        onUnpublish={
                          canPublish && theme.publishedId
                            ? () => {
                                void runAction(
                                  `unpublish:${theme.id}`,
                                  () => unpublishTheme(theme.id),
                                  {
                                    busy: t("theme.store.unpublishing"),
                                    done: t("theme.store.unpublishedTheme"),
                                  },
                                );
                              }
                            : undefined
                        }
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === "official" && (
            <>
              <p className="theme-hint">{t("theme.store.officialHint")}</p>
              {officialBusy ? (
                <p className="theme-empty">{t("theme.store.officialLoading")}</p>
              ) : officialThemes.length === 0 ? (
                <p className="theme-empty">
                  {officialError
                    ? t("theme.store.officialError")
                    : t("theme.store.emptyOfficial")}
                </p>
              ) : (
                <div className="theme-grid">
                  {officialThemes.map((theme) => (
                    <ThemeCard
                      key={theme.id}
                      theme={theme}
                      active={activeId === theme.id}
                      busy={runningAction !== null}
                      onApply={() => applyTheme(theme.id)}
                      onDuplicate={() => duplicate(theme)}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {tab === "account" && (
            <>
              <div className="theme-store__toolbar">
                <button
                  type="button"
                  className="theme-button"
                  disabled={accountBusy || runningAction !== null}
                  data-testid="theme-sync-account"
                  onClick={sync}
                >
                  {accountBusy || runningAction === "sync"
                    ? t("theme.account.syncing")
                    : t("theme.account.sync")}
                </button>
              </div>
              <p className="theme-hint">{t("theme.store.accountLibraryHint")}</p>
              {accountThemes.length === 0 ? (
                <p className="theme-empty">{t("theme.store.emptyAccount")}</p>
              ) : (
                <div className="theme-grid">
                  {accountThemes.map((theme) => (
                    <ThemeCard
                      key={theme.id}
                      theme={theme}
                      active={activeId === theme.id}
                      busy={runningAction !== null}
                      onApply={() => applyTheme(theme.id)}
                      onCopyToDevice={() => {
                        void runAction(
                          `copy-device:${theme.id}`,
                          () => copyAccountThemeToDevice(theme.id),
                          {
                            busy: t("theme.account.copyingToDevice"),
                            done: t("theme.account.copiedToDevice"),
                          },
                        );
                      }}
                      onMoveToDevice={() => {
                        if (
                          !window.confirm(
                            t("theme.store.moveToDeviceConfirm", {
                              name: theme.name,
                            }),
                          )
                        )
                          return;
                        void runAction(
                          `move-device:${theme.id}`,
                          () => moveAccountThemeToDevice(theme.id),
                          {
                            busy: t("theme.account.movingToDevice"),
                            done: t("theme.account.movedToDevice"),
                          },
                        );
                      }}
                      onRemoveAccount={() => {
                        if (
                          !window.confirm(
                            t("theme.account.removeConfirm", {
                              name: theme.name,
                            }),
                          )
                        )
                          return;
                        void runAction(
                          `remove-account:${theme.id}`,
                          () => removeThemeFromAccount(theme.id),
                          {
                            busy: t("theme.account.removing"),
                            done: t("theme.account.removed"),
                          },
                        );
                      }}
                      onExport={() => download(theme)}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {tab === "server" && (
            <>
              {serverThemesForTab.length === 0 ? (
                <p className="theme-empty">{t("theme.store.emptyServer")}</p>
              ) : (
                <div className="theme-grid">
                  {serverThemesForTab.map((theme) => (
                    <ThemeCard
                      key={theme.id}
                      theme={theme}
                      active={activeId === theme.id}
                      busy={runningAction !== null}
                      onApply={() => applyTheme(theme.id)}
                      onDuplicate={() => duplicate(theme)}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {tab === "packs" && (
            <>
              <div className="theme-store__toolbar">
                <button
                  type="button"
                  className="theme-button theme-button--primary"
                  data-testid="pack-new"
                  onClick={() => setEditingPack(null)}
                >
                  {t("theme.packs.newPack")}
                </button>
              </div>
              {allPacks.length === 0 ? (
                <p className="theme-empty">{t("theme.store.emptyPacks")}</p>
              ) : (
                <div className="theme-pack-list">
                  {allPacks.map((pack) => {
                    const editable =
                      pack.origin === "device" || pack.origin === "account";
                    return (
                      <PackCard
                        key={pack.id}
                        pack={pack}
                        selected={selectedPackId === pack.id}
                        busy={runningAction !== null}
                        onUse={() => selectSoundPack(pack.id)}
                        onEdit={editable ? () => setEditingPack(pack) : undefined}
                        onDuplicate={
                          pack.origin === "official"
                            ? () => {
                                void runAction(
                                  `duplicate-pack:${pack.id}`,
                                  () => duplicateOfficialPack(pack.id),
                                  {
                                    busy: t("theme.store.duplicating"),
                                    done: t("theme.store.duplicated"),
                                  },
                                );
                              }
                            : undefined
                        }
                        onDelete={
                          pack.origin === "device"
                            ? () => confirmDeletePack(pack)
                            : undefined
                        }
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === "presets" && (
            <div className="theme-grid">
              {BUILTIN_THEME_CATALOG.map((theme) => (
                <PresetThemeCard
                  key={theme.id}
                  base={theme}
                  activeId={activeId}
                  busy={runningAction !== null}
                  onApply={applyTheme}
                  onDuplicate={duplicate}
                />
              ))}
            </div>
          )}
        </div>

        {editingAdvanced !== undefined && (
          <div className="theme-editor-backdrop">
            <AdvancedThemeEditor
              theme={editingAdvanced}
              onClose={() => setEditingAdvanced(undefined)}
            />
          </div>
        )}
        {editingTheme !== undefined && (
          <div className="theme-editor-backdrop">
            <ThemeEditor
              theme={editingTheme}
              canPublish={canPublish}
              onClose={() => setEditingTheme(undefined)}
            />
          </div>
        )}
        {editingPack !== undefined && (
          <div className="theme-editor-backdrop">
            <SoundPackEditor
              pack={editingPack}
              onClose={() => setEditingPack(undefined)}
            />
          </div>
        )}
      </section>
    </div>,
    document.body,
  );
}
