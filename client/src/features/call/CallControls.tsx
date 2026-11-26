import { useTranslation } from "react-i18next";
import { MicIcon } from "@/components/Icons/mic";
import { PhoneIcon } from "@/components/Icons/phone";
import { ScreenIcon } from "@/components/Icons/screen";
import { CameraIcon } from "@/components/Icons/camera";
import {
  openScreenSelector,
  toggleMicrophone,
  toggleDeafened,
  toggleCamera,
  startStreaming,
  stopStreaming,
  sairDaSala,
} from "@/lib/runtime";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useStreaming } from "@/stores/streaming";
import { useCamera } from "@/stores/camera";
import { isMobileDevice } from "@/lib/device";
import { isAndroidNativeApp } from "@/lib/native/background";
import { GiMusicalNotes } from "react-icons/gi";

interface Props {
  ajustesAbertos: boolean;
  aoAlternarAjustes: (ancora: DOMRect) => void;
  efeitosAbertos?: boolean;
  aoAlternarEfeitos?: (ancora: DOMRect) => void;
}

const situacoes = {
  conectando: "call.status.connecting",
  conectado: "call.status.connected",
  reconectando: "call.status.reconnecting",
  "sem-conexao": "call.status.offline",
} as const;

export function ControlesDaChamada({
  ajustesAbertos,
  aoAlternarAjustes,
  efeitosAbertos = false,
  aoAlternarEfeitos,
}: Props) {
  const { t } = useTranslation();
  const { muted: mudo, deafened: surdo } = useAudio();
  const { connection: situacao, room } = useCall();
  const mudoServidor = useCall((state) => state.serverMuted);
  const surdoServidor = useCall((state) => state.serverDeafened);
  const resumo = useCall((state) =>
    state.rooms.find((item) => item.code === state.room?.code),
  );
  const podeFalar = (resumo ?? room)?.podeFalar !== false;
  const podeCamera = (resumo ?? room)?.podeCamera !== false;
  const podeTela = (resumo ?? room)?.podeTela !== false;
  const podeEfeitos = (resumo ?? room)?.podeEfeitos !== false;
  const sharing = useStreaming((state) => state.sharing);
  const camera = useCamera((state) => state.enabled);
  // Android browsers have no getDisplayMedia; the native app uses
  // MediaProjection. If a share is already running, always keep the stop button.
  const mostrarTela = !isMobileDevice() || isAndroidNativeApp() || sharing;

  const alternarTela = async () => {
    if (sharing) return stopStreaming();
    // In the browser, the selector is that of Chrome itself; on the desktop we open ours.
    if (await openScreenSelector()) await startStreaming();
  };

  return (
    <footer className="call-controls">
      <div className="voice-status">
        <span className="signal-bars">
          <i />
          <i />
          <i />
          <i />
        </span>
        <div>
          <strong data-testid="situacao">{t(situacoes[situacao])}</strong>
          <span data-testid="detalhe-da-situacao">
            {surdo
              ? t("call.controls.allMuted")
              : mudo
                ? t("call.controls.micOff")
                : t("call.controls.micOn")}
          </span>
        </div>
      </div>

      <div className="control-dock">
        {/* Slim pull handle above the dock: it opens the audio drawer and
            replaces the old gear button, which is gone from the row. */}
        <button
          type="button"
          className="audio-drawer-pull"
          title={t("call.controls.audioSettings")}
          aria-label={t("call.controls.audioSettings")}
          aria-expanded={ajustesAbertos}
          data-testid="abrir-ajustes-de-audio"
          onClick={(event) =>
            aoAlternarAjustes(event.currentTarget.getBoundingClientRect())
          }
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 15 6-6 6 6" />
          </svg>
        </button>
        <div className="control-actions">
        <div className="control-group">
          <button
            className={`control-button round ${mudo ? "is-off" : ""}`}
            title={
              mudoServidor
                ? t("call.controls.serverMuted")
                : mudo
                  ? t("call.controls.unmuteMic")
                  : t("call.controls.muteMic")
            }
            aria-label={
              mudoServidor
                ? t("call.controls.serverMuted")
                : mudo
                  ? t("call.controls.unmuteMic")
                  : t("call.controls.muteMic")
            }
            aria-pressed={mudo}
            disabled={!podeFalar || mudoServidor}
            data-testid="botao-microfone"
            onClick={() => void toggleMicrophone()}
          >
            <span className="control-icon">
              <MicIcon isMuted={mudo} />
            </span>
          </button>

          <button
            className={`control-button round ${surdo ? "is-off" : ""}`}
            title={
              surdoServidor
                ? t("call.controls.serverDeafened")
                : surdo
                  ? t("call.controls.undeafen")
                  : t("call.controls.deafen")
            }
            aria-label={
              surdoServidor
                ? t("call.controls.serverDeafened")
                : surdo
                  ? t("call.controls.undeafen")
                  : t("call.controls.deafen")
            }
            aria-pressed={surdo}
            disabled={surdoServidor}
            data-testid="botao-surdez"
            onClick={() => void toggleDeafened()}
          >
            <span className="control-icon">
              <PhoneIcon isMuted={surdo} />
            </span>
          </button>
        </div>

        <button
          className={`control-button round screen-button ${camera ? "active" : ""}`}
          title={camera ? t("call.controls.turnCameraOff") : t("call.controls.turnCameraOn")}
          aria-label={
            camera
              ? t("call.controls.turnCameraOff")
              : t("call.controls.turnCameraOn")
          }
          aria-pressed={camera}
          disabled={!room || !podeCamera}
          data-testid="botao-camera"
          onClick={() => void toggleCamera()}
        >
          <span className="control-icon">
            <CameraIcon />
          </span>
        </button>

        {mostrarTela && (
          <button
            className={`control-button round screen-button ${sharing ? "active" : ""}`}
            title={
              sharing
                ? t("call.controls.stopSharing")
                : t("call.controls.shareScreen")
            }
            aria-label={
              sharing
                ? t("call.controls.stopSharing")
                : t("call.controls.shareScreen")
            }
            aria-pressed={sharing}
            disabled={!room || ajustesAbertos || !podeTela}
            data-testid="botao-tela"
            onClick={() => void alternarTela()}
          >
            <span className="control-icon">
              <ScreenIcon sharing={sharing} />
            </span>
          </button>
        )}

        {aoAlternarEfeitos && (
          <button
            className="control-button round subtle"
            title={t("call.controls.soundEffects")}
            aria-label={t("call.controls.soundEffects")}
            aria-expanded={efeitosAbertos}
            disabled={ajustesAbertos || !podeEfeitos}
            data-testid="botao-efeitos"
            onClick={(event) =>
              aoAlternarEfeitos(event.currentTarget.getBoundingClientRect())
            }
          >
            <GiMusicalNotes size="18px" />
          </button>
        )}

        <button
          className="control-button round danger"
          title={t("call.controls.leave")}
          aria-label={t("call.controls.leave")}
          disabled={!room}
          data-testid="botao-sair"
          onClick={sairDaSala}
        >
          <span className="control-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                className="glyph"
                d="M4.2 13.4c4.3-4.2 11.3-4.2 15.6 0l-1.7 2.6-3.2-1.1v-2.3a11 11 0 0 0-5.8 0v2.3l-3.2 1.1-1.7-2.6Z"
              />
            </svg>
          </span>
        </button>
        </div>
      </div>
    </footer>
  );
}
