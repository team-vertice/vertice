import "@/components/Panel.css";
import { useTranslation } from "react-i18next";
import { useFloatingPanel } from "@/hooks/useFloatingPanel";
import { adjustParticipantVolume, hasStreamSound } from "@/lib/runtime";
import { useAudio } from "@/stores/audio";

export interface VolumeTarget {
  peerId: string;
  name: string;
  anchor: DOMRect;
}

interface Props {
  target: VolumeTarget | null;
  onClose: () => void;
}

export function VolumePanel({ target, onClose }: Props) {
  const { t } = useTranslation();
  const volumesOf = useAudio((state) => state.volumesOf);
  const { panel, style } = useFloatingPanel<HTMLElement>(
    target?.anchor ?? null,
    onClose,
  );
  // Subscribing to the map keeps the dashboard up to date when the value changes.
  useAudio((state) => state.volumes);

  if (!target) return null;
  const settings = volumesOf(target.name);
  const change = (value: Parameters<typeof adjustParticipantVolume>[2]) =>
    adjustParticipantVolume(target.peerId, target.name, value);

  return (
    <section
      className="floating-panel volume-panel"
      role="dialog"
      aria-label={t("audio.volume.aria", { nome: target.name })}
      ref={panel}
      style={style}
      data-testid="painel-de-volume"
      onPointerLeave={onClose}
    >
      <h3>{target.name}</h3>
      <p className="panel-note">{t("audio.volume.onlyForYou")}</p>
      <label className="panel-slider">
        <span>
          {t("audio.volume.voice")} <b>{Math.round(settings.voz * 100)}%</b>
        </span>
        <input
          type="range"
          min={0}
          max={200}
          step={5}
          value={Math.round(settings.voz * 100)}
          data-testid="volume-voz"
          onChange={(event) => change({ voz: Number(event.target.value) / 100 })}
        />
      </label>
      {hasStreamSound(target.peerId) && (
        <label className="panel-slider">
          <span>
            {t("audio.volume.stream")}{" "}
            <b>{Math.round(settings.transmissao * 100)}%</b>
          </span>
          <input
            type="range"
            min={0}
            max={200}
            step={5}
            value={Math.round(settings.transmissao * 100)}
            data-testid="volume-transmissao"
            onChange={(event) => change({ transmissao: Number(event.target.value) / 100 })}
          />
        </label>
      )}
      <label className="panel-check">
        <input
          type="checkbox"
          checked={settings.silenciado}
          data-testid="silenciar-participante"
          onChange={(event) => change({ silenciado: event.target.checked })}
        />
        <span>{t("audio.volume.mutePerson")}</span>
      </label>
    </section>
  );
}
