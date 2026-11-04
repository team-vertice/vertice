import "@/components/Panel.css";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { IoSettingsOutline } from "react-icons/io5";
import { useFloatingPanel } from "@/hooks/useFloatingPanel";
import {
  escolherCamera,
  escolherQualidadeDaCamera,
  listarCameras,
} from "@/lib/runtime";
import {
  qualidadesDisponiveis,
  rotuloDaQualidade,
  type CameraQuality,
} from "@/lib/webrtc/camera-quality";
import { useCamera } from "@/stores/camera";

const valorDaQualidade = (qualidade: CameraQuality): string =>
  `${qualidade.altura}x${qualidade.fps}`;

function qualidadeDoValor(valor: string): CameraQuality | null {
  const [altura, fps] = valor.split("x").map(Number);
  if (!altura || !fps) return null;
  return { altura, fps };
}

/**
 * Gear on the local camera card: choose the camera and the quality it supports.
 *
 * The quality list comes from `track.getCapabilities()`, so a 480p camera does
 * not offer 1080p and a 30 fps camera does not offer 60 fps.
 */
export function AjustesDaCamera() {
  const { t } = useTranslation();
  const [ancora, setAncora] = useState<DOMRect | null>(null);
  const dispositivos = useCamera((state) => state.dispositivos);
  const dispositivoId = useCamera((state) => state.dispositivoId);
  const qualidade = useCamera((state) => state.qualidade);
  const capacidades = useCamera((state) => state.capacidades);

  // Stable on purpose: the popover focuses the first field only when it opens.
  // If this changes on every quality update, the focus jumps back to the device
  // selector and the open quality dropdown closes.
  const fechar = useCallback(() => setAncora(null), []);

  useEffect(() => {
    if (!ancora) return;
    void listarCameras();
    const midia = navigator.mediaDevices;
    if (!midia?.addEventListener) return;
    const atualizar = () => void listarCameras();
    midia.addEventListener("devicechange", atualizar);
    return () => midia.removeEventListener("devicechange", atualizar);
  }, [ancora]);

  const alternar = (event: MouseEvent<HTMLButtonElement>) => {
    if (ancora) {
      setAncora(null);
      return;
    }
    setAncora(event.currentTarget.getBoundingClientRect());
  };

  return (
    <>
      <button
        type="button"
        className="participant-camera-settings"
        title={t("call.camera.settings")}
        aria-label={t("call.camera.settings")}
        aria-haspopup="dialog"
        aria-expanded={Boolean(ancora)}
        data-testid="ajustes-camera"
        onClick={alternar}
      >
        <IoSettingsOutline size="14px" />
      </button>
      {ancora ? (
        <PopupDaCamera
          ancora={ancora}
          dispositivos={dispositivos}
          dispositivoId={dispositivoId}
          qualidade={qualidade}
          capacidades={capacidades}
          aoFechar={fechar}
        />
      ) : null}
    </>
  );
}

function PopupDaCamera({
  ancora,
  dispositivos,
  dispositivoId,
  qualidade,
  capacidades,
  aoFechar,
}: {
  ancora: DOMRect;
  dispositivos: { id: string; nome: string }[];
  dispositivoId: string;
  qualidade: CameraQuality;
  capacidades: { larguraMax: number; alturaMax: number; fpsMax: number } | null;
  aoFechar: () => void;
}) {
  const { t } = useTranslation();
  const primeiro = useRef<HTMLSelectElement>(null);
  const { painel: panel, estilo } = useFloatingPanel<HTMLDivElement>(
    ancora,
    aoFechar,
    capacidades,
  );

  useEffect(() => {
    primeiro.current?.focus();
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") aoFechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aoFechar]);

  const dispositivoAtual = dispositivos.some(
    (item) => item.id === dispositivoId,
  )
    ? dispositivoId
    : "";

  const opcoes = qualidadesDisponiveis(capacidades);
  if (
    !opcoes.some(
      (item) =>
        item.altura === qualidade.altura && item.fps === qualidade.fps,
    )
  )
    opcoes.push(qualidade);

  return createPortal(
    <div
      ref={panel}
      className="floating-panel camera-settings-popover"
      role="dialog"
      aria-label={t("call.camera.settings")}
      style={estilo}
      data-testid="ajustes-camera-popover"
    >
      <h3>{t("call.camera.title")}</h3>
      <label className="panel-select">
        <span>{t("call.camera.device")}</span>
        <select
          ref={primeiro}
          value={dispositivoAtual}
          data-testid="camera-dispositivo"
          onChange={(event) => void escolherCamera(event.target.value)}
        >
          <option value="">{t("call.camera.systemDefault")}</option>
          {dispositivos.map((item) => (
            <option key={item.id} value={item.id}>
              {item.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="panel-select">
        <span>{t("call.camera.quality")}</span>
        <select
          value={valorDaQualidade(qualidade)}
          data-testid="camera-qualidade"
          onChange={(event) => {
            const escolhida = qualidadeDoValor(event.target.value);
            if (escolhida) void escolherQualidadeDaCamera(escolhida);
          }}
        >
          {opcoes.map((item) => (
            <option
              key={valorDaQualidade(item)}
              value={valorDaQualidade(item)}
            >
              {rotuloDaQualidade(item)}
            </option>
          ))}
        </select>
      </label>
      {capacidades ? (
        <p className="panel-note" data-testid="camera-limites">
          {t("call.camera.qualityNote", {
            largura: capacidades.larguraMax,
            altura: capacidades.alturaMax,
            fps: capacidades.fpsMax,
          })}
        </p>
      ) : null}
    </div>,
    document.body,
  );
}
