import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "@/i18n/languages";
import { previewSound } from "@/lib/audio/notices";
import {
  deleteThemeAsset,
  saveThemeAsset,
  themeAssetUrl,
} from "@/lib/theme/local-library";
import { BUILTIN_SOUND_PACK, BUILTIN_THEMES } from "@/lib/theme/presets";
import { validateImage, validateSound } from "@/lib/theme/validation";
import { useTheme, type ThemeAssetFiles } from "@/stores/theme";
import {
  ADVANCED_THEME_MOTIONS,
  SOUND_SLOTS,
  type AdvancedTheme,
  type AdvancedThemeAsset,
  type SoundSlot,
  type Theme,
} from "@/types/theme";

const ASSET_REFERENCE = /url\(\s*(["']?)\[(\d+)\]\1\s*\)/gi;
const IMAGE_EXTENSIONS: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
};

function imageMime(file: File): string {
  if (file.type && file.type.startsWith("image/")) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_EXTENSIONS[extension] ?? "image/png";
}

type AssetEntry = AdvancedThemeAsset & { file?: File };

const copy = {
  pt: {
    title: "Edição avançada",
    create: "Novo tema avançado",
    motion: "Animação",
    motionHint:
      "Movimento de entrada dos painéis ao aplicar o tema. “Sem animação” desliga as transições.",
    none: "Sem animação",
    fade: "Dissolver",
    lift: "Deslizar",
    snap: "Em passos",
    glide: "Deslizar de lado",
    bloom: "Zoom suave",
    reveal: "Abrir cortina",
    glint: "Reflexo de luz",
    default: "Padrão do app",
    hint: "CSS local dos painéis, botões e ícones. Seletores: .sidebar e .room-glyph. Ícones: PNG, WebP ou JPEG em Base64. Comece os nomes de @keyframes com vt-theme-.",
    assets: "Arquivos do tema",
    assetsHint:
      "Envie imagens e referencie pelo índice sequencial no CSS: [0], [1], [2]… (ex.: background-image: url([0])). Os arquivos ficam salvos na biblioteca local de temas; Base64 continua funcionando. Remover um arquivo reindexa os seguintes.",
    addAssets: "Adicionar imagens",
    insertAsset: "Usar no CSS",
    removeAsset: "Remover",
    emptyAssets: "Nenhuma imagem enviada.",
    invalidAsset: "Use apenas PNG, JPEG, WebP, AVIF ou GIF.",
    assetTooLarge: "Imagem grande demais.",
    assetError:
      "O CSS referencia um arquivo que não existe. Use apenas índices da lista de arquivos.",
    inlineAssetError:
      "Não consegui converter uma imagem Base64 do CSS. Use PNG, JPEG, WebP, AVIF ou GIF de até 30 MB.",
    presetProfileNote:
      "Tema predefinido com perfil visual {{profile}}: o CSS base vem embutido no app. O campo acima serve para acrescentar ajustes.",
    presetCopiedNote:
      "CSS do perfil visual {{profile}} copiado para o campo acima. O perfil continua ativo como base para o restante do app.",
    presetNote:
      "Este tema predefinido não tem CSS personalizado salvo: o visual vem das cores e do fundo. O campo acima serve para acrescentar ajustes.",
    error:
      "Revise o CSS. Use seletores locais e funções sem recursos externos.",
  },
  en: {
    title: "Advanced editing",
    create: "New advanced theme",
    motion: "Animation",
    motionHint:
      "How panels enter when the theme is applied. “No animation” turns transitions off.",
    none: "No animation",
    fade: "Fade",
    lift: "Slide",
    snap: "Stepped",
    glide: "Side glide",
    bloom: "Soft zoom",
    reveal: "Curtain reveal",
    glint: "Light reflection",
    default: "App default",
    hint: "Local CSS for panels, buttons and icons. Selectors: .sidebar and .room-glyph. Icons: Base64 PNG, WebP or JPEG. Start @keyframes names with vt-theme-.",
    assets: "Theme files",
    assetsHint:
      "Upload images and reference them by sequential index in CSS: [0], [1], [2]… (e.g. background-image: url([0])). Files stay in the local theme library; Base64 still works. Removing a file reindexes the following ones.",
    addAssets: "Add images",
    insertAsset: "Use in CSS",
    removeAsset: "Remove",
    emptyAssets: "No images uploaded.",
    invalidAsset: "Use PNG, JPEG, WebP, AVIF or GIF only.",
    assetTooLarge: "Image is too large.",
    assetError:
      "The CSS references a file that does not exist. Use only indexes from the file list.",
    inlineAssetError:
      "Could not convert a Base64 image from the CSS. Use PNG, JPEG, WebP, AVIF or GIF up to 30 MB.",
    presetProfileNote:
      "Preset theme with visual profile {{profile}}: its base CSS is built into the app. The field above is for extra adjustments.",
    presetCopiedNote:
      "The {{profile}} visual profile CSS was copied to the field above. The profile stays active as the base for the rest of the app.",
    presetNote:
      "This preset theme has no custom CSS saved: its look comes from the colors and background. The field above is for extra adjustments.",
    error:
      "Check your CSS. Use local selectors and functions without external resources.",
  },
  es: {
    title: "Edición avanzada",
    create: "Nuevo tema avanzado",
    motion: "Animación",
    motionHint:
      "Movimiento de entrada de los paneles al aplicar el tema. “Sin animación” desactiva las transiciones.",
    none: "Sin animación",
    fade: "Fundido",
    lift: "Deslizar",
    snap: "En pasos",
    glide: "Deslizar de lado",
    bloom: "Zoom suave",
    reveal: "Abrir cortina",
    glint: "Reflejo de luz",
    default: "Predeterminado de la app",
    hint: "CSS local de paneles, botones e iconos. Selectores: .sidebar y .room-glyph. Iconos: PNG, WebP o JPEG en Base64. Los nombres de @keyframes deben empezar por vt-theme-.",
    assets: "Archivos del tema",
    assetsHint:
      "Sube imágenes y referéncialas por índice secuencial en el CSS: [0], [1], [2]… (ej.: background-image: url([0])). Los archivos quedan guardados en la biblioteca local de temas; Base64 sigue funcionando. Al quitar un archivo se reindexan los siguientes.",
    addAssets: "Añadir imágenes",
    insertAsset: "Usar en CSS",
    removeAsset: "Quitar",
    emptyAssets: "Ninguna imagen subida.",
    invalidAsset: "Usa solo PNG, JPEG, WebP, AVIF o GIF.",
    assetTooLarge: "La imagen es demasiado grande.",
    assetError:
      "El CSS referencia un archivo que no existe. Usa solo índices de la lista de archivos.",
    inlineAssetError:
      "No se pudo convertir una imagen Base64 del CSS. Usa PNG, JPEG, WebP, AVIF o GIF de hasta 30 MB.",
    presetProfileNote:
      "Tema predefinido con perfil visual {{profile}}: su CSS base viene integrado en la app. El campo superior sirve para añadir ajustes.",
    presetCopiedNote:
      "El CSS del perfil visual {{profile}} se copió al campo superior. El perfil sigue activo como base para el resto de la app.",
    presetNote:
      "Este tema predefinido no tiene CSS personalizado guardado: el aspecto viene de los colores y del fondo. El campo superior sirve para añadir ajustes.",
    error:
      "Revisa el CSS. Usa selectores locales y funciones sin recursos externos.",
  },
};

export function useAdvancedThemeCopy() {
  const { i18n } = useTranslation();
  return copy[
    normalizeLanguage(i18n.resolvedLanguage ?? i18n.language) ?? "pt"
  ];
}

function AssetThumbnail({ asset }: { asset: AssetEntry }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    if (asset.file) {
      objectUrl = URL.createObjectURL(asset.file);
      setUrl(objectUrl);
      return () => {
        URL.revokeObjectURL(objectUrl!);
      };
    }
    if (asset.id) {
      void themeAssetUrl(asset.id).then((resolved) => {
        if (alive) setUrl(resolved);
      });
    } else {
      setUrl(null);
    }
    return () => {
      alive = false;
    };
  }, [asset.file, asset.id]);

  if (!url)
    return (
      <span className="theme-asset-thumb theme-asset-thumb--empty" aria-hidden="true">
        🖼
      </span>
    );
  return <img className="theme-asset-thumb" src={url} alt="" loading="lazy" />;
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
  const profile = theme?.advanced?.profile;
  const presetName = profile
    ? (BUILTIN_THEMES.find((item) => item.advanced?.profile === profile)
        ?.name ?? profile)
    : null;
  const presetCssNote = theme
    ? presetName
      ? (theme.advanced?.css?.trim()
          ? labels.presetCopiedNote
          : labels.presetProfileNote
        ).replace("{{profile}}", presetName)
      : !theme.advanced?.css?.trim()
        ? labels.presetNote
        : null
    : null;
  const [name, setName] = useState(theme?.name ?? "");
  const [css, setCss] = useState(theme?.advanced?.css ?? "");
  const cssRef = useRef<HTMLTextAreaElement>(null);
  const [motion, setMotion] = useState<AdvancedTheme["motion"]>(
    theme?.advanced?.motion ?? "fade",
  );
  const [assets, setAssets] = useState<AssetEntry[]>(() =>
    (theme?.advanced?.assets ?? []).map((asset) => ({ ...asset })),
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

  const pickAssets = (files: FileList | null) => {
    if (!files?.length) return;
    const additions: AssetEntry[] = [];
    let problem: string | null = null;
    for (const file of Array.from(files)) {
      const failure = validateImage(file);
      if (failure) {
        problem = failure === "too-large" ? labels.assetTooLarge : labels.invalidAsset;
        continue;
      }
      additions.push({
        id: "",
        name: file.name.slice(0, 160) || "file",
        mime: imageMime(file),
        size: file.size,
        file,
      });
    }
    setError(problem ?? "");
    if (additions.length) setAssets((current) => [...current, ...additions]);
  };

  const removeAsset = (index: number) => {
    setAssets((current) => current.filter((_, position) => position !== index));
    setCss((current) =>
      current.replace(ASSET_REFERENCE, (full, _quote, raw) => {
        const value = Number(raw);
        if (value === index) return "none";
        if (value > index) return `url([${value - 1}])`;
        return full;
      }),
    );
  };

  const insertAssetReference = (index: number) => {
    const token = `url([${index}])`;
    const textarea = cssRef.current;
    setCss((current) => {
      const start = textarea?.selectionStart ?? current.length;
      const end = textarea?.selectionEnd ?? current.length;
      return current.slice(0, start) + token + current.slice(end);
    });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    const uploadedIds: string[] = [];
    try {
      const finalAssets: AdvancedThemeAsset[] = [];
      for (const asset of assets) {
        if (asset.id) {
          finalAssets.push({
            id: asset.id,
            name: asset.name,
            mime: asset.mime,
            ...(asset.size !== undefined ? { size: asset.size } : {}),
          });
          continue;
        }
        if (!asset.file) continue;
        const id = await saveThemeAsset(asset.file, {
          name: asset.name,
          mime: asset.mime,
        });
        uploadedIds.push(id);
        finalAssets.push({
          id,
          name: asset.name,
          mime: asset.mime,
          size: asset.file.size,
        });
      }
      const advanced: AdvancedTheme = {
        ...theme?.advanced,
        css,
        motion,
        ...(finalAssets.length ? { assets: finalAssets } : {}),
      };
      if (!finalAssets.length) delete advanced.assets;
      await saveAdvancedTheme(
        { id: theme?.id, name, advanced },
        sounds,
      );
      onClose();
    } catch (failure) {
      for (const id of uploadedIds)
        await deleteThemeAsset(id).catch(() => undefined);
      const reason = (failure as Error).message;
      setError(
        reason === "css"
          ? labels.error
          : reason === "asset"
            ? labels.assetError
            : reason === "inline-asset"
              ? labels.inlineAssetError
              : t("theme.editor.saveError", { defaultValue: reason }),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="theme-editor theme-editor--advanced"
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
      <div className="theme-editor__scroll advanced-theme-editor__body">
        <div className="advanced-theme-editor__main">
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
            ref={cssRef}
            className="advanced-theme-css"
            aria-describedby="advanced-theme-css-hint"
            rows={9}
            spellCheck={false}
            value={css}
            onChange={(event) => setCss(event.target.value)}
            placeholder=".sidebar { border-radius: 12px; }"
          />
        </label>
        <p className="theme-hint" id="advanced-theme-css-hint">
          {labels.hint}
        </p>
        {presetCssNote && (
          <p className="theme-hint advanced-theme-preset-note">{presetCssNote}</p>
        )}
        <label className="theme-field">
          <span>{labels.motion}</span>
          <select
            value={motion}
            aria-describedby="advanced-theme-motion-hint"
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
          <small
            className="theme-hint"
            id="advanced-theme-motion-hint"
          >
            {labels.motionHint}
          </small>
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
        <aside className="advanced-theme-editor__assets">
          <fieldset className="theme-field">
            <legend>{labels.assets}</legend>
            <p className="theme-hint" id="advanced-theme-assets-hint">
              {labels.assetsHint}
            </p>
            <label className="theme-file">
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                data-testid="advanced-theme-assets"
                onChange={(event) => {
                  pickAssets(event.target.files);
                  event.target.value = "";
                }}
              />
              <span>{labels.addAssets}</span>
            </label>
            {assets.length === 0 ? (
              <p className="theme-hint">{labels.emptyAssets}</p>
            ) : (
              <div className="theme-assets-list">
                {assets.map((asset, index) => (
                  <div
                    className="theme-asset-row"
                    key={asset.id || `${asset.name}-${index}`}
                  >
                    <AssetThumbnail asset={asset} />
                    <span className="theme-asset-index">[{index}]</span>
                    <span className="theme-asset-name">{asset.name}</span>
                    <span className="theme-asset-size">
                      {Math.max(1, Math.round((asset.size ?? 0) / 1024))} KB
                    </span>
                    <button
                      type="button"
                      className="theme-store__small"
                      onClick={() => insertAssetReference(index)}
                    >
                      {labels.insertAsset}
                    </button>
                    <button
                      type="button"
                      className="theme-store__small"
                      onClick={() => removeAsset(index)}
                    >
                      {labels.removeAsset}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </fieldset>
        </aside>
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
