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
  leaveRoom,
} from "@/lib/runtime";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useStreaming } from "@/stores/streaming";
import { useCamera } from "@/stores/camera";
import { isMobileDevice } from "@/lib/device";
import { isAndroidNativeApp } from "@/lib/native/background";
import { GiMusicalNotes } from "react-icons/gi";

interface Props {
  settingsOpen: boolean;
  onToggleSettings: (ancora: DOMRect) => void;
  effectsOpen?: boolean;
  onToggleEffects?: (ancora: DOMRect) => void;
}

const situations = {
  conectando: "call.status.connecting",
  conectado: "call.status.connected",
  reconectando: "call.status.reconnecting",
  "sem-conexao": "call.status.offline",
} as const;

export function CallControls({
  settingsOpen,
  onToggleSettings,
  effectsOpen = false,
  onToggleEffects,
}: Props) {
  const { t } = useTranslation();
  const { muted, deafened } = useAudio();
  const { connection, room } = useCall();
  const serverMuted = useCall((state) => state.serverMuted);
  const serverDeafened = useCall((state) => state.serverDeafened);
  const summary = useCall((state) =>
    state.rooms.find((item) => item.code === state.room?.code),
  );
  const canSpeak = (summary ?? room)?.podeFalar !== false;
  const canUseCamera = (summary ?? room)?.podeCamera !== false;
  const canShareScreen = (summary ?? room)?.podeTela !== false;
  const canUseEffects = (summary ?? room)?.podeEfeitos !== false;
  const sharing = useStreaming((state) => state.sharing);
  const camera = useCamera((state) => state.enabled);
  // Android browsers have no getDisplayMedia; the native app uses
  // MediaProjection. If a share is already running, always keep the stop button.
  const showScreen = !isMobileDevice() || isAndroidNativeApp() || sharing;

  const toggleScreen = async () => {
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
          <strong data-testid="situacao">{t(situations[connection])}</strong>
          <span data-testid="detalhe-da-situacao">
            {deafened
              ? t("call.controls.allMuted")
              : muted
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
          aria-expanded={settingsOpen}
          data-testid="abrir-ajustes-de-audio"
          onClick={(event) =>
            onToggleSettings(event.currentTarget.getBoundingClientRect())
          }
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 15 6-6 6 6" />
          </svg>
        </button>
        <div className="control-actions">
        <div className="control-group">
          <button
            className={`control-button round ${muted ? "is-off" : ""}`}
            title={
              serverMuted
                ? t("call.controls.serverMuted")
                : muted
                  ? t("call.controls.unmuteMic")
                  : t("call.controls.muteMic")
            }
            aria-label={
              serverMuted
                ? t("call.controls.serverMuted")
                : muted
                  ? t("call.controls.unmuteMic")
                  : t("call.controls.muteMic")
            }
            aria-pressed={muted}
            disabled={!canSpeak || serverMuted}
            data-testid="botao-microfone"
            onClick={() => void toggleMicrophone()}
          >
            <span className="control-icon">
              <MicIcon isMuted={muted} />
            </span>
          </button>

          <button
            className={`control-button round ${deafened ? "is-off" : ""}`}
            title={
              serverDeafened
                ? t("call.controls.serverDeafened")
                : deafened
                  ? t("call.controls.undeafen")
                  : t("call.controls.deafen")
            }
            aria-label={
              serverDeafened
                ? t("call.controls.serverDeafened")
                : deafened
                  ? t("call.controls.undeafen")
                  : t("call.controls.deafen")
            }
            aria-pressed={deafened}
            disabled={serverDeafened}
            data-testid="botao-surdez"
            onClick={() => void toggleDeafened()}
          >
            <span className="control-icon">
              <PhoneIcon isMuted={deafened} />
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
          disabled={!room || !canUseCamera}
          data-testid="botao-camera"
          onClick={() => void toggleCamera()}
        >
          <span className="control-icon">
            <CameraIcon />
          </span>
        </button>

        {showScreen && (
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
            disabled={!room || settingsOpen || !canShareScreen}
            data-testid="botao-tela"
            onClick={() => void toggleScreen()}
          >
            <span className="control-icon">
              <ScreenIcon sharing={sharing} />
            </span>
          </button>
        )}

        {onToggleEffects && (
          <button
            className="control-button round subtle"
            title={t("call.controls.soundEffects")}
            aria-label={t("call.controls.soundEffects")}
            aria-expanded={effectsOpen}
            disabled={settingsOpen || !canUseEffects}
            data-testid="botao-efeitos"
            onClick={(event) =>
              onToggleEffects(event.currentTarget.getBoundingClientRect())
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
          onClick={leaveRoom}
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
