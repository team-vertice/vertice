import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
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
  onOpenApps?: () => void;
}

const situations = {
  connecting: "call.status.connecting",
  connected: "call.status.connected",
  reconnecting: "call.status.reconnecting",
  offline: "call.status.offline",
} as const;

export function CallControls({
  settingsOpen,
  onToggleSettings,
  effectsOpen = false,
  onToggleEffects,
  onOpenApps,
}: Props) {
  const { t } = useTranslation();
  const { muted, deafened } = useAudio();
  const { connection, room } = useCall();
  const serverMuted = useCall((state) => state.serverMuted);
  const serverDeafened = useCall((state) => state.serverDeafened);
  const summary = useCall((state) =>
    state.rooms.find((item) => item.code === state.room?.code),
  );
  const canSpeak = (summary ?? room)?.canSpeak !== false;
  const canUseCamera = (summary ?? room)?.canCamera !== false;
  const canShareScreen = (summary ?? room)?.canShareScreen !== false;
  const canUseEffects = (summary ?? room)?.canUseEffects !== false;
  const canUseApps = (summary ?? room)?.canUseApps !== false;
  const micUnavailable = !canSpeak || serverMuted;
  const micLabel = !canSpeak
    ? t("call.controls.roomMuted")
    : serverMuted
      ? t("call.controls.serverMuted")
      : muted
        ? t("call.controls.unmuteMic")
        : t("call.controls.muteMic");
  const micStatus = !canSpeak
    ? t("call.controls.roomMuted")
    : serverMuted
      ? t("call.controls.serverMuted")
      : deafened
        ? t("call.controls.allMuted")
        : muted
          ? t("call.controls.micOff")
          : t("call.controls.micOn");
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
          <strong data-testid="status">{t(situations[connection])}</strong>
          <span data-testid="status-detail">
            {micStatus}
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
          data-testid="open-audio-settings"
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
            className={`control-button round ${muted || micUnavailable ? "is-off" : ""}`}
            title={micLabel}
            aria-label={micLabel}
            aria-pressed={muted || micUnavailable}
            disabled={micUnavailable}
            data-testid="microphone-button"
            onClick={() => void toggleMicrophone()}
          >
            <span className="control-icon">
              <MicIcon isMuted={muted || micUnavailable} />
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
            data-testid="deafen-button"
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
          data-testid="camera-button"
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
            data-testid="screen-button"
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
            data-testid="effects-button"
            onClick={(event) =>
              onToggleEffects(event.currentTarget.getBoundingClientRect())
            }
          >
            <GiMusicalNotes size="18px" />
          </button>
        )}

        {onOpenApps && (
          <button
            className="control-button round subtle"
            title={t("apps.button")}
            aria-label={t("apps.button")}
            disabled={!room || settingsOpen || !canUseApps}
            data-testid="apps-button"
            onClick={onOpenApps}
          >
            <Icon name="gamepad" size={18} />
          </button>
        )}

        <button
          className="control-button round danger"
          title={t("call.controls.leave")}
          aria-label={t("call.controls.leave")}
          disabled={!room}
          data-testid="leave-button"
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
