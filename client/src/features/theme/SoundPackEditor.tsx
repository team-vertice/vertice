import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { previewSound } from "@/lib/audio/notices";
import { BUILTIN_SOUND_PACK } from "@/lib/theme/presets";
import { useTheme } from "@/stores/theme";
import {
  MAX_SOUND_BYTES,
  SOUND_SLOTS,
  type SoundPack,
  type SoundSlot,
  type SoundSource,
} from "@/types/theme";

const SOUND_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/mp4",
]);

function validateSound(file: File): string | null {
  if (!SOUND_TYPES.has(file.type) && !/\.(mp3|ogg|wav|webm|m4a)$/i.test(file.name))
    return "invalid";
  if (file.size > MAX_SOUND_BYTES) return "too-large";
  return null;
}

export function SoundPackEditor({
  pack,
  onClose,
}: {
  pack?: SoundPack | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const translate = t as (key: string, options?: Record<string, unknown>) => string;
  const saveSoundPack = useTheme((state) => state.saveSoundPack);
  const [name, setName] = useState(pack?.name ?? "");
  const [slots, setSlots] = useState<
    Partial<Record<SoundSlot, SoundSource>>
  >(pack?.slots ?? {});
  const [files, setFiles] = useState<
    Partial<Record<SoundSlot, File | null>>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sourceFor = (slot: SoundSlot): SoundSource | undefined =>
    slots[slot] ?? BUILTIN_SOUND_PACK.slots[slot];

  const previewSlot = async (slot: SoundSlot) => {
    const file = files[slot];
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

  const pick = (slot: SoundSlot, file: File | undefined) => {
    if (!file) return;
    const problem = validateSound(file);
    if (problem) {
      setError(translate(`theme.editor.${problem}`));
      return;
    }
    setError(null);
    setFiles((current) => ({ ...current, [slot]: file }));
  };

  const clear = (slot: SoundSlot) => {
    setSlots((current) => {
      const next = { ...current };
      delete next[slot];
      return next;
    });
    setFiles((current) => ({ ...current, [slot]: null }));
  };

  const save = async () => {
    if (!name.trim()) {
      setError(t("theme.editor.nameRequired"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveSoundPack(
        { id: pack?.id, name, slots },
        { sounds: files },
      );
      onClose();
    } catch (cause) {
      setError(String((cause as Error)?.message ?? cause));
    } finally {
      setSaving(false);
    }
  };

  const title = useMemo(
    () =>
      pack
        ? t("theme.packs.editPack")
        : t("theme.packs.newPack"),
    [pack, t],
  );

  return (
    <div className="theme-editor" data-testid="sound-pack-editor">
      <header className="theme-editor__header">
        <h3>{title}</h3>
        <button
          type="button"
          className="theme-store__icon"
          aria-label={t("theme.common.close")}
          onClick={onClose}
        >
          ×
        </button>
      </header>

      <div className="theme-editor__scroll">
        <label className="theme-field">
          <span>{t("theme.packs.name")}</span>
          <input
            value={name}
            maxLength={48}
            placeholder={t("theme.packs.namePlaceholder")}
            data-testid="sound-pack-name"
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <p className="theme-hint">{t("theme.packs.hint")}</p>

        <div className="theme-sounds">
          {SOUND_SLOTS.map((slot) => (
            <div className="theme-sound-row" key={slot}>
              <span className="theme-sound-row__label">
                {translate(`theme.slots.${slot}`)}
              </span>
              <span className="theme-sound-row__value">
                {files[slot] instanceof File
                  ? files[slot]?.name
                  : slots[slot]
                    ? t("theme.editor.customSound")
                    : t("theme.editor.defaultSound")}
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
                    pick(slot, event.target.files?.[0] ?? undefined)
                  }
                />
                {t("theme.editor.upload")}
              </label>
              <button
                type="button"
                className="theme-store__small"
                onClick={() => clear(slot)}
              >
                {t("theme.editor.useDefault")}
              </button>
            </div>
          ))}
        </div>

        {error && (
          <p className="theme-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <footer className="theme-editor__footer">
        <button type="button" className="theme-button" onClick={onClose}>
          {t("theme.common.cancel")}
        </button>
        <button
          type="button"
          className="theme-button theme-button--primary"
          disabled={saving}
          data-testid="sound-pack-save"
          onClick={() => void save()}
        >
          {saving ? t("theme.common.saving") : t("theme.common.save")}
        </button>
      </footer>
    </div>
  );
}
