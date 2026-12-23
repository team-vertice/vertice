import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { previewSound } from "@/lib/audio/notices";
import { BUILTIN_SOUND_PACK } from "@/lib/theme/presets";
import { resolvePalette, useTheme } from "@/stores/theme";
import { validateImage, validateSound } from "@/lib/theme/validation";
import {
  SOUND_SLOTS,
  type SoundSlot,
  type SoundSource,
  type Theme,
  type ResolvedThemePalette,
} from "@/types/theme";
import { ThemePreview } from "./ThemePreview";

export function ThemeEditor({
  theme,
  canPublish = false,
  onClose,
}: {
  theme?: Theme | null;
  canPublish?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const translate = t as (key: string, options?: Record<string, unknown>) => string;
  const saveTheme = useTheme((state) => state.saveTheme);
  const packs = useTheme((state) => state.allPacks)();
  const [name, setName] = useState(theme?.name ?? "");
  const [kind, setKind] = useState<"solid" | "gradient" | "media">(
    theme?.background.kind ?? "solid",
  );
  const [color, setColor] = useState(
    theme?.background.kind === "solid" ? theme.background.color : "#101312",
  );
  const [from, setFrom] = useState(
    theme?.background.kind === "gradient" ? theme.background.from : "#112b36",
  );
  const [to, setTo] = useState(
    theme?.background.kind === "gradient" ? theme.background.to : "#0b1018",
  );
  const [angle, setAngle] = useState(
    theme?.background.kind === "gradient" ? theme.background.angle : 135,
  );
  const [overlay, setOverlay] = useState(theme?.overlay ?? 0);
  const [blur, setBlur] = useState(theme?.blur ?? 0);
  const [fit, setFit] = useState<"cover" | "contain">(theme?.fit ?? "cover");
  const [position, setPosition] = useState(theme?.position ?? "center");
  const [palette, setPalette] = useState<ResolvedThemePalette>(() =>
    resolvePalette(theme?.palette),
  );
  const [soundPackId, setSoundPackId] = useState(theme?.soundPackId ?? "");
  const [published, setPublished] = useState(Boolean(theme?.published));
  const [overrides, setOverrides] = useState<
    Partial<Record<SoundSlot, SoundSource>>
  >(theme?.soundOverrides ?? {});
  const [backgroundFile, setBackgroundFile] = useState<File | null>(null);
  const [backgroundPreview, setBackgroundPreview] = useState<string | null>(null);
  const [soundFiles, setSoundFiles] = useState<
    Partial<Record<SoundSlot, File | null>>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!backgroundFile) {
      setBackgroundPreview(null);
      return;
    }
    const url = URL.createObjectURL(backgroundFile);
    setBackgroundPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [backgroundFile]);

  const selectedPack = useMemo(
    () => packs.find((pack) => pack.id === soundPackId) ?? null,
    [packs, soundPackId],
  );

  const previewTheme: Theme = useMemo(() => {
    let background = theme?.background ?? { kind: "solid" as const, color };
    if (kind === "solid") background = { kind: "solid", color };
    else if (kind === "gradient")
      background = { kind: "gradient", from, to, angle };
    else if (backgroundPreview)
      background = {
        kind: "media",
        url: backgroundPreview,
        mime: backgroundFile?.type || "image/*",
      };
    return {
      id: "theme-editor-preview",
      name: name || t("theme.editor.previewName"),
      origin: theme?.origin ?? "device",
      background,
      overlay,
      blur,
      fit,
      position,
      palette,
    };
  }, [
    angle,
    backgroundFile?.type,
    backgroundPreview,
    blur,
    color,
    fit,
    from,
    kind,
    name,
    overlay,
    palette,
    position,
    t,
    theme,
    to,
  ]);

  const pickBackground = (file: File | undefined) => {
    if (!file) return;
    const problem = validateImage(file);
    if (problem) {
      setError(translate(`theme.editor.${problem}`));
      return;
    }
    setError(null);
    setBackgroundFile(file);
  };

  const pickSound = (slot: SoundSlot, file: File | undefined) => {
    if (!file) return;
    const problem = validateSound(file);
    if (problem) {
      setError(translate(`theme.editor.${problem}`));
      return;
    }
    setError(null);
    setSoundFiles((current) => ({ ...current, [slot]: file }));
  };

  const clearSound = (slot: SoundSlot) => {
    setOverrides((current) => {
      const next = { ...current };
      delete next[slot];
      return next;
    });
    setSoundFiles((current) => ({ ...current, [slot]: null }));
  };

  const save = async () => {
    if (!name.trim()) {
      setError(t("theme.editor.nameRequired"));
      return;
    }
    if (kind === "media" && !backgroundFile && theme?.background.kind !== "media") {
      setError(t("theme.editor.imageRequired"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveTheme(
        {
          id: theme?.id,
          name,
          backgroundKind: kind,
          color,
          from,
          to,
          angle,
          overlay,
          blur,
          fit,
          position,
          palette,
          soundPackId: soundPackId || null,
          soundOverrides: overrides,
          published,
        },
        { background: backgroundFile, sounds: soundFiles },
      );
      onClose();
    } catch (cause) {
      setError(String((cause as Error)?.message ?? cause));
    } finally {
      setSaving(false);
    }
  };

  const sourceFor = (slot: SoundSlot): SoundSource | undefined =>
    overrides[slot] ?? selectedPack?.slots[slot] ?? BUILTIN_SOUND_PACK.slots[slot];

  const previewSlot = async (slot: SoundSlot) => {
    const file = soundFiles[slot];
    if (file instanceof File) {
      const url = URL.createObjectURL(file);
      try {
        await previewSound(slot, { kind: "url", url });
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
      return;
    }
    await previewSound(slot, sourceFor(slot));
  };

  return (
    <div className="theme-editor theme-editor--split" data-testid="theme-editor">
      <header className="theme-editor__header">
        <h3>{theme ? t("theme.editor.editTheme") : t("theme.editor.newTheme")}</h3>
        <button
          type="button"
          className="theme-store__icon"
          aria-label={t("theme.common.close")}
          onClick={onClose}
        >
          ×
        </button>
      </header>

      <div className="theme-editor__body">
        <div className="theme-editor__preview-col">
          <div className="theme-editor__preview">
            <ThemePreview
              theme={previewTheme}
              className="theme-preview--large"
              mock
            />
          </div>
        </div>

        <div className="theme-editor__fields">
          <fieldset className="theme-group">
            <legend>{t("theme.editor.basic")}</legend>
            <label>
              <span>{t("theme.editor.name")}</span>
              <input
                value={name}
                maxLength={48}
                placeholder={t("theme.editor.namePlaceholder")}
                data-testid="theme-name"
                onChange={(event) => setName(event.target.value)}
              />
            </label>
          </fieldset>

          <fieldset className="theme-group">
            <legend>{t("theme.editor.background")}</legend>
            <div className="theme-segment">
              {(["solid", "gradient", "media"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={kind === value ? "is-active" : ""}
                  data-testid={`theme-background-${value}`}
                  onClick={() => setKind(value)}
                >
                  {translate(`theme.editor.${value}`)}
                </button>
              ))}
            </div>

            {kind === "solid" && (
              <div className="theme-group__row">
                <label>
                  <span>{t("theme.editor.color")}</span>
                  <input
                    type="color"
                    value={color}
                    onChange={(event) => setColor(event.target.value)}
                  />
                </label>
              </div>
            )}

            {kind === "gradient" && (
              <div className="theme-group__row">
                <label>
                  <span>{t("theme.editor.from")}</span>
                  <input
                    type="color"
                    value={from}
                    onChange={(event) => setFrom(event.target.value)}
                  />
                </label>
                <label>
                  <span>{t("theme.editor.to")}</span>
                  <input
                    type="color"
                    value={to}
                    onChange={(event) => setTo(event.target.value)}
                  />
                </label>
                <label>
                  <span>{t("theme.editor.angle")}</span>
                  <input
                    type="number"
                    min={0}
                    max={360}
                    value={angle}
                    onChange={(event) => setAngle(Number(event.target.value))}
                  />
                </label>
              </div>
            )}

            {kind === "media" && (
              <div className="theme-group__media">
                <span>{t("theme.editor.image")}</span>
                <label className="theme-file">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                    data-testid="theme-background-file"
                    onChange={(event) =>
                      pickBackground(event.target.files?.[0] ?? undefined)
                    }
                  />
                  <span>
                    {backgroundFile?.name ??
                      (theme?.background.kind === "media"
                        ? t("theme.editor.replaceFile")
                        : t("theme.editor.chooseFile"))}
                  </span>
                </label>
                <p className="theme-hint">{t("theme.editor.imageHint")}</p>
              </div>
            )}
          </fieldset>

          <fieldset className="theme-group">
            <legend>{t("theme.editor.palette.title")}</legend>
            <p className="theme-hint">{t("theme.editor.palette.hint")}</p>
            <div className="theme-colors">
              {(
                [
                  "accent",
                  "ink",
                  "inkLight",
                  "muted",
                  "canvas",
                  "panel",
                  "panelSoft",
                  "danger",
                  "warning",
                  "online",
                  "away",
                  "busy",
                  "offline",
                  "avatarA",
                  "avatarB",
                  "avatarC",
                  "avatarD",
                  "bot",
                  "mention",
                  "link",
                  "commandPrefix",
                  "commandName",
                  "attachment",
                  "preview",
                ] as const
              ).map((key) => (
                <label key={key}>
                  <span>{translate(`theme.editor.palette.${key}`)}</span>
                  <input
                    type="color"
                    value={palette[key]}
                    data-testid={`theme-color-${key}`}
                    onChange={(event) =>
                      setPalette((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                  />
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="theme-group">
            <legend>{t("theme.editor.adjustments")}</legend>
            <div className="theme-group__row">
              <label>
                <span>
                  {t("theme.editor.overlay")} · {overlay}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={overlay}
                  onChange={(event) => setOverlay(Number(event.target.value))}
                />
              </label>
              <label>
                <span>
                  {t("theme.editor.blur")} · {blur}px
                </span>
                <input
                  type="range"
                  min={0}
                  max={24}
                  value={blur}
                  onChange={(event) => setBlur(Number(event.target.value))}
                />
              </label>
            </div>
            <div className="theme-group__row">
              <label>
                <span>{t("theme.editor.fit")}</span>
                <select
                  value={fit}
                  onChange={(event) =>
                    setFit(event.target.value as "cover" | "contain")
                  }
                >
                  <option value="cover">{t("theme.editor.cover")}</option>
                  <option value="contain">{t("theme.editor.contain")}</option>
                </select>
              </label>
              <label>
                <span>{t("theme.editor.position")}</span>
                <select
                  value={position}
                  onChange={(event) => setPosition(event.target.value)}
                >
                  <option value="center">{t("theme.editor.center")}</option>
                  <option value="top">{t("theme.editor.top")}</option>
                  <option value="bottom">{t("theme.editor.bottom")}</option>
                  <option value="left">{t("theme.editor.left")}</option>
                  <option value="right">{t("theme.editor.right")}</option>
                </select>
              </label>
            </div>
          </fieldset>

          <fieldset className="theme-group">
            <legend>{t("theme.editor.sounds")}</legend>
            <label>
              <span>{t("theme.editor.soundPack")}</span>
              <select
                value={soundPackId}
                onChange={(event) => setSoundPackId(event.target.value)}
              >
                <option value="">{t("theme.editor.noPack")}</option>
                {packs.map((pack) => (
                  <option key={pack.id} value={pack.id}>
                    {pack.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="theme-hint">{t("theme.editor.soundHint")}</p>
            <div className="theme-sounds">
              {SOUND_SLOTS.map((slot) => (
                <div className="theme-sound-row" key={slot}>
                  <span className="theme-sound-row__label">
                    {translate(`theme.slots.${slot}`)}
                  </span>
                  <span className="theme-sound-row__value">
                    {soundFiles[slot] instanceof File
                      ? soundFiles[slot]?.name
                      : sourceFor(slot)?.kind === "builtin"
                        ? t("theme.editor.defaultSound")
                        : t("theme.editor.customSound")}
                  </span>
                  <button
                    type="button"
                    className="theme-store__small"
                    onClick={() => void previewSlot(slot)}
                  >
                    {t("theme.editor.preview")}
                  </button>
                  <label className="theme-store__small theme-sound-row__file">
                    <input
                      type="file"
                      accept="audio/mpeg,audio/ogg,audio/wav,audio/webm,audio/mp4"
                      onChange={(event) =>
                        pickSound(slot, event.target.files?.[0] ?? undefined)
                      }
                    />
                    {t("theme.editor.upload")}
                  </label>
                  <button
                    type="button"
                    className="theme-store__small"
                    onClick={() => clearSound(slot)}
                  >
                    {t("theme.editor.useDefault")}
                  </button>
                </div>
              ))}
            </div>
          </fieldset>

          {canPublish && (
            <div className="theme-publish">
              <label className="theme-check">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(event) => setPublished(event.target.checked)}
                />
                <span>{t("theme.editor.publish")}</span>
              </label>
              <p className="theme-hint">{t("theme.editor.publishHint")}</p>
            </div>
          )}

          {error && (
            <p className="theme-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>

      <footer className="theme-editor__footer">
        <button type="button" className="theme-button" onClick={onClose}>
          {t("theme.common.cancel")}
        </button>
        <button
          type="button"
          className="theme-button theme-button--primary"
          disabled={saving}
          data-testid="theme-save"
          onClick={() => void save()}
        >
          {saving ? t("theme.common.saving") : t("theme.common.save")}
        </button>
      </footer>
    </div>
  );
}
