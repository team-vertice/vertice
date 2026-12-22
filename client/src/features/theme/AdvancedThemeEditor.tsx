import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "@/i18n/languages";
import { previewSound } from "@/lib/audio/notices";
import { scopedThemeCss } from "@/lib/theme/advanced";
import { BUILTIN_SOUND_PACK } from "@/lib/theme/presets";
import { validateSound } from "@/lib/theme/validation";
import { useTheme, type ThemeAssetFiles } from "@/stores/theme";
import {
  ADVANCED_THEME_MOTIONS,
  SOUND_SLOTS,
  type AdvancedTheme,
  type SoundSlot,
  type Theme,
} from "@/types/theme";

const copy = {
  pt: {
    title: "Edição avançada",
    create: "Novo tema avançado",
    motion: "Animação",
    none: "Sem animação",
    fade: "Dissolver",
    lift: "Deslizar",
    snap: "Em passos",
    glide: "Deslizar de lado",
    bloom: "Zoom suave",
    reveal: "Abrir cortina",
    glint: "Reflexo de luz",
    hint: "CSS local dos painéis, botões e ícones. Seletores: .sidebar e .room-glyph. Ícones: PNG, WebP ou JPEG em Base64. Comece os nomes de @keyframes com vt-theme-.",
    error:
      "Revise o CSS. Use até 24 mil caracteres, seletores locais e funções sem recursos externos.",
  },
  en: {
    title: "Advanced editing",
    create: "New advanced theme",
    motion: "Animation",
    none: "No animation",
    fade: "Fade",
    lift: "Slide",
    snap: "Stepped",
    glide: "Side glide",
    bloom: "Soft zoom",
    reveal: "Curtain reveal",
    glint: "Light reflection",
    hint: "Local CSS for panels, buttons and icons. Selectors: .sidebar and .room-glyph. Icons: Base64 PNG, WebP or JPEG. Start @keyframes names with vt-theme-.",
    error:
      "Check your CSS. Use up to 24,000 characters, local selectors and functions without external resources.",
  },
  es: {
    title: "Edición avanzada",
    create: "Nuevo tema avanzado",
    motion: "Animación",
    none: "Sin animación",
    fade: "Fundido",
    lift: "Deslizar",
    snap: "En pasos",
    glide: "Deslizar de lado",
    bloom: "Zoom suave",
    reveal: "Abrir cortina",
    glint: "Reflejo de luz",
    hint: "CSS local de paneles, botones e iconos. Selectores: .sidebar y .room-glyph. Iconos: PNG, WebP o JPEG en Base64. Los nombres de @keyframes deben empezar por vt-theme-.",
    error:
      "Revisa el CSS. Usa hasta 24.000 caracteres, selectores locales y funciones sin recursos externos.",
  },
};

export function useAdvancedThemeCopy() {
  const { i18n } = useTranslation();
  return copy[
    normalizeLanguage(i18n.resolvedLanguage ?? i18n.language) ?? "pt"
  ];
}

export function AdvancedThemeEditor({
  theme,
  onClose,
}: {
  theme: Theme | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const labels = useAdvancedThemeCopy();
  const saveAdvancedTheme = useTheme((state) => state.saveAdvancedTheme);
  const packs = useTheme((state) => state.allPacks)();
  const selectedId = useTheme((state) => state.selectedPackId);
  const [name, setName] = useState(theme?.name ?? "");
  const [css, setCss] = useState(theme?.advanced?.css ?? "");
  const [motion, setMotion] = useState<AdvancedTheme["motion"]>(
    theme?.advanced?.motion ?? "fade",
  );
  const [sounds, setSounds] = useState<NonNullable<ThemeAssetFiles["sounds"]>>(
    {},
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pack =
    packs.find((item) => item.id === (selectedId ?? theme?.soundPackId)) ??
    BUILTIN_SOUND_PACK;

  const preview = async (slot: SoundSlot) => {
    const file = sounds[slot];
    if (file) {
      const url = URL.createObjectURL(file);
      const audio = new Audio(url);
      audio.addEventListener("ended", () => URL.revokeObjectURL(url), {
        once: true,
      });
      await audio.play().catch(() => {
        URL.revokeObjectURL(url);
        setError(t("theme.editor.invalid"));
      });
      return;
    }
    const override = file === null ? undefined : theme?.soundOverrides?.[slot];
    await previewSound(
      slot,
      override ?? pack.slots[slot] ?? BUILTIN_SOUND_PACK.slots[slot],
    );
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      scopedThemeCss(css);
      await saveAdvancedTheme(
        { id: theme?.id, name, advanced: { ...theme?.advanced, css, motion } },
        sounds,
      );
      onClose();
    } catch (failure) {
      const reason = (failure as Error).message;
      setError(
        reason === "css"
          ? labels.error
          : t("theme.editor.saveError", { defaultValue: reason }),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="theme-editor"
      onSubmit={save}
      data-testid="advanced-theme-editor"
    >
      <header className="theme-editor__header">
        <h3>{theme ? labels.title : labels.create}</h3>
        <button
          type="button"
          className="theme-store__icon"
          disabled={saving}
          aria-label={t("theme.common.close")}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <div className="theme-editor__scroll">
        <label className="theme-field">
          <span>{t("theme.editor.name")}</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </label>
        <label className="theme-field">
          <span>CSS</span>
          <textarea
            className="advanced-theme-css"
            aria-describedby="advanced-theme-css-hint"
            rows={9}
            maxLength={24_000}
            spellCheck={false}
            value={css}
            onChange={(event) => setCss(event.target.value)}
            placeholder=".sidebar { border-radius: 12px; }"
          />
        </label>
        <p className="theme-hint" id="advanced-theme-css-hint">
          {labels.hint}
        </p>
        <label className="theme-field">
          <span>{labels.motion}</span>
          <select
            value={motion}
            onChange={(event) =>
              setMotion(event.target.value as AdvancedTheme["motion"])
            }
          >
            {ADVANCED_THEME_MOTIONS.map((option) => (
              <option value={option} key={option}>
                {labels[option]}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="theme-field">
          <legend>{t("theme.editor.sounds")}</legend>
          <div className="theme-sounds">
            {SOUND_SLOTS.map((slot) => (
              <div className="theme-sound-row" key={slot}>
                <span className="theme-sound-row__label">
                  {t(`theme.slots.${slot}`)}
                </span>
                <span className="theme-sound-row__value">
                  {sounds[slot]?.name ??
                    (sounds[slot] === undefined && theme?.soundOverrides?.[slot]
                      ? t("theme.editor.customSound")
                      : t("theme.editor.defaultSound"))}
                </span>
                <button
                  type="button"
                  className="theme-store__small"
                  onClick={() => void preview(slot)}
                >
                  {t("theme.editor.preview")}
                </button>
                <label className="theme-store__small theme-sound-row__file">
                  <input
                    type="file"
                    accept=".wav,.ogg,.mp3,.webm,.m4a"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (!file) return;
                      const failure = validateSound(file);
                      setError(
                        failure === "invalid"
                          ? t("theme.editor.invalid")
                          : failure
                            ? t("theme.editor.too-large")
                            : "",
                      );
                      if (!failure)
                        setSounds((previous) => ({
                          ...previous,
                          [slot]: file,
                        }));
                    }}
                  />
                  {t("theme.editor.upload")}
                </label>
                <button
                  type="button"
                  className="theme-store__small"
                  onClick={() =>
                    setSounds((previous) => ({ ...previous, [slot]: null }))
                  }
                >
                  {t("theme.editor.useDefault")}
                </button>
              </div>
            ))}
          </div>
        </fieldset>
        {error && (
          <p className="theme-notice is-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <footer className="theme-editor__footer">
        <button
          type="button"
          className="theme-button"
          onClick={onClose}
          disabled={saving}
        >
          {t("theme.common.cancel")}
        </button>
        <button
          type="submit"
          className="theme-button theme-button--primary"
          disabled={saving}
        >
          {saving ? t("theme.common.saving") : t("theme.common.save")}
        </button>
      </footer>
    </form>
  );
}
