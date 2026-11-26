import "@/components/Panel.css";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  hasTurn,
  audioDiagnostics,
  adjustMicrophoneGain,
  adjustSensitivity,
  adjustMasterVolume,
  protectionState,
  changeMicrophone,
  changeSuppressionMode,
  changeMicrophonePreferences,
  changeOutput,
} from "@/lib/runtime";
import { noiseModeAvailable } from "@/lib/noise";
import { AUDIO_EXPERIMENT } from "@/config";
import { useAudio } from "@/stores/audio";
import { type Device, useDevices } from "./useDevices";
import { useMicrophoneLevel } from "./useMicrophoneLevel";

interface Props {
  /**
 * Rectangle of the button that opened the panel; null when it is closed.
 */
  anchor: DOMRect | null;
  onClose: () => void;
  /** The call controls travel with the drawer, at its top. */
  controls?: ReactNode;
}

/**
 * The control shows percentage; below the threshold is range from 0 to 1.
 */
function describeSensitivity(value: number, alwaysOpen: string): string {
  return value > 0 ? `${Math.round(value * 100)}%` : alwaysOpen;
}

/**
 * Stored device that is not plugged in now appears as the default — and the
 *  choice remains saved, to be valid again when he returns.
 */
const visibleChoice = (id: string, list: Device[]): string =>
  list.some((device) => device.id === id) ? id : "";

function DeviceSelector({
  label,
  testId,
  value,
  list,
  onSelect,
}: {
  label: string;
  testId: string;
  value: string;
  list: Device[];
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <label className="panel-select">
      <span>{label}</span>
      <select
        value={visibleChoice(value, list)}
        data-testid={testId}
        onChange={(event) => onSelect(event.target.value)}
      >
        <option value="">{t("audio.panel.systemDefault")}</option>
        {list.map((device) => (
          <option key={device.id} value={device.id}>
            {device.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AudioPanel({ anchor, onClose, controls }: Props) {
  const { t } = useTranslation();
  const open = Boolean(anchor);
  const audio = useAudio();
  const level = useMicrophoneLevel(open && !audio.muted);
  const devices = useDevices(open);
  const [diagnostic, setDiagnostic] = useState("");
  const [numbers, setNumbers] = useState<ReturnType<
    typeof audioDiagnostics
  > | null>(null);
  const [turn, setTurn] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [dockCenter, setDockCenter] = useState<number | null>(null);

  // Fullscreen is drawn only inside the fullscreen element. The drawer lives in
  // a portal, so it has to follow that element to remain visible.
  const [portalTarget, setPortalTarget] = useState<HTMLElement>(() =>
    document.fullscreenElement instanceof HTMLElement &&
    document.fullscreenElement.classList.contains("main-content")
      ? document.fullscreenElement
      : document.body,
  );

  useEffect(() => {
    const sync = () => {
      const cheio = document.fullscreenElement;
      setPortalTarget(
        cheio instanceof HTMLElement && cheio.classList.contains("main-content")
          ? cheio
          : document.body,
      );
    };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  // The drawer opens over the control dock: it follows the dock's center, which
  // moves with the stage (and with the window) instead of staying at the right
  // edge of the screen.
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const handle = document.querySelector<HTMLElement>(
        ".app-shell .main-content > .call-controls .control-dock .audio-drawer-pull",
      );
      const rect = handle?.getBoundingClientRect();
      setDockCenter(
        rect ? rect.left + rect.width / 2 : null,
      );
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);

  // Close keeps the drawer mounted for the exit animation; opening cancels a
  // pending exit if the person reopens it quickly.
  useEffect(() => {
    if (open) {
      setMounted(true);
      setLeaving(false);
      return;
    }
    if (!mounted) return;
    setLeaving(true);
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(
      () => {
        setMounted(false);
        setLeaving(false);
      },
      reduced ? 0 : 220,
    );
    return () => window.clearTimeout(id);
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const { canceller, cancellationActive } = protectionState();
      setDiagnostic(
        cancellationActive
          ? t("audio.panel.mixMinusActive", {
              estado: canceller?.confiavel
                ? t("audio.panel.cancelling")
                : t("audio.panel.estimating"),
            })
          : "",
      );
      setNumbers(audioDiagnostics());
      setTurn(hasTurn());
    };
    update();
    const id = setInterval(update, 1500);
    return () => clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  return createPortal(
    <section
      className={`audio-drawer${leaving ? " is-closing" : ""}`}
      role="dialog"
      aria-label={t("audio.panel.title")}
      data-testid="painel-de-audio"
      style={
        dockCenter === null
          ? undefined
          : ({ "--drawer-centro": `${dockCenter}px` } as CSSProperties)
      }
    >
      <button
        type="button"
        className="audio-drawer-pull is-drawer"
        aria-label={t("audio.panel.close")}
        title={t("audio.panel.close")}
        data-testid="fechar-painel-de-audio"
        onClick={onClose}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 15 6-6 6 6" />
        </svg>
      </button>
      {controls ? <div className="audio-drawer-controls">{controls}</div> : null}
      <div className="audio-drawer-body">
        <div className="panel-group">
          <h3>{t("audio.panel.myMic")}</h3>
          <p className="panel-note">{t("audio.panel.myMicNote")}</p>
          <DeviceSelector
            label={t("audio.panel.microphone")}
            testId="dispositivo-microfone"
            value={audio.microphoneId}
            list={devices.microphones}
            onSelect={(id) => void changeMicrophone(id)}
          />
          <label className="panel-slider">
            <span>
              {t("audio.panel.gain")}{" "}
              <b data-testid="valor-ganho">
                {Math.round(audio.microphoneGain * 100)}%
              </b>
            </span>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={Math.round(audio.microphoneGain * 100)}
              data-testid="ganho-do-microfone"
              onChange={(event) =>
                adjustMicrophoneGain(Number(event.target.value) / 100)
              }
            />
          </label>
          <label className="panel-slider">
            <span>
              {t("audio.panel.sensitivity")}{" "}
              <b data-testid="valor-sensibilidade">
                {describeSensitivity(
                  audio.sensitivity,
                  t("audio.panel.alwaysOpen"),
                )}
              </b>
            </span>
            <input
              type="range"
              min={0}
              max={30}
              step={1}
              value={Math.round(audio.sensitivity * 100)}
              data-testid="sensibilidade"
              onChange={(event) =>
                adjustSensitivity(Number(event.target.value) / 100)
              }
            />
            <span className="mic-meter">
              <i
                className={
                  audio.sensitivity <= 0 || level >= audio.sensitivity
                    ? "passando"
                    : ""
                }
                style={{ width: `${Math.min(100, level * 140)}%` }}
                data-testid="nivel-do-microfone"
              />
            </span>
          </label>
          <div
            className="noise-modes"
            role="radiogroup"
            aria-label={t("audio.panel.noiseSuppression")}
          >
            {(["rnnoise", "web", "off"] as const).map((mode) => {
              const disabled =
                mode === "rnnoise" && !noiseModeAvailable("rnnoise");
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={audio.noiseSuppressionMode === mode}
                  className={`noise-mode${audio.noiseSuppressionMode === mode ? " is-active" : ""}`}
                  data-testid={`supressao-${mode}`}
                  disabled={disabled}
                  title={
                    disabled
                      ? t("audio.panel.rnnoiseUnavailable")
                      : t(`audio.panel.noiseMode.${mode}`)
                  }
                  onClick={() => void changeSuppressionMode(mode)}
                >
                  {t(`audio.panel.noiseMode.${mode}`)}
                </button>
              );
            })}
          </div>
          <label className="panel-check">
            <input
              type="checkbox"
              checked={audio.microphonePreferences.echoCancellation}
              data-testid="cancelamento-de-eco"
              onChange={(event) =>
                void changeMicrophonePreferences({
                  echoCancellation: event.target.checked,
                })
              }
            />
            <span>{t("audio.panel.echoCancellation")}</span>
          </label>
          {!AUDIO_EXPERIMENT.withoutAutoGain && (
            <label className="panel-check">
              <input
                type="checkbox"
                checked={audio.microphonePreferences.autoGainControl}
                data-testid="ganho-automatico"
                onChange={(event) =>
                  void changeMicrophonePreferences({
                    autoGainControl: event.target.checked,
                  })
                }
              />
              <span>{t("audio.panel.autoGain")}</span>
            </label>
          )}
        </div>

        <div className="panel-group">
          <h3>{t("audio.panel.broadcast")}</h3>
          <label className="panel-check">
            <input
              type="checkbox"
              checked={audio.extraProtection}
              data-testid="protecao-de-retorno"
              onChange={(event) =>
                audio.setExtraProtection(event.target.checked)
              }
            />
            <span>{t("audio.panel.cutSharedSound")}</span>
          </label>
          <p className="panel-note">{t("audio.panel.cutSharedHint")}</p>
          {diagnostic && (
            <p className="panel-note" data-testid="diagnostic-de-audio">
              {diagnostic}
            </p>
          )}
          {/*
   * When someone doesn't connect, this is where you find out why: without
   *             TURN, two restricted networks cannot reach each other.
   */}
          <p className="panel-note" data-testid="situacao-do-turn">
            {turn ? t("audio.panel.turnOk") : t("audio.panel.sturn")}
          </p>
        </div>

        <div className="panel-group">
          <h3>{t("audio.panel.howAudioRuns")}</h3>
          <p className="panel-note" data-testid="numbers-do-audio">
            {numbers?.context
              ? t("audio.panel.playbackAt", {
                  taxa: (numbers.context.sampleRate / 1000).toFixed(1),
                })
              : t("audio.panel.playbackNotStarted")}
            {numbers?.microphone &&
              ` · ${t("audio.panel.micAt", {
                taxa: ((numbers.microphone.sampleRate ?? 0) / 1000).toFixed(1),
              })}`}
            {numbers?.stream &&
              ` · ${t("audio.panel.streamAt", {
                taxa: ((numbers.stream.sampleRate ?? 0) / 1000).toFixed(1),
                canais:
                  numbers.stream.channels === 2
                    ? t("audio.panel.stereo")
                    : t("audio.panel.mono"),
              })}`}
          </p>
          {numbers?.context &&
            numbers.microphone?.sampleRate &&
            numbers.microphone.sampleRate !== numbers.context.sampleRate && (
              <p className="panel-note" data-testid="alerta-de-taxa">
                {t("audio.panel.rateMismatch")}
              </p>
            )}
        </div>

        <div className="panel-group">
          <h3>{t("audio.panel.whatIHear")}</h3>
          <DeviceSelector
            label={t("audio.panel.output")}
            testId="dispositivo-saida"
            value={audio.outputId}
            list={devices.outputs}
            onSelect={(id) => void changeOutput(id)}
          />
          <label className="panel-check">
            <input
              type="checkbox"
              checked={audio.soundNotices}
              data-testid="avisos-sonoros"
              onChange={(event) =>
                audio.setSoundNotices(event.target.checked)
              }
            />
            <span>{t("audio.panel.soundAlerts")}</span>
          </label>
          <label className="panel-check">
            <input
              type="checkbox"
              checked={audio.receiveShake}
              data-testid="receber-shake"
              onChange={(event) =>
                audio.setReceiveShake(event.target.checked)
              }
            />
            <span>{t("audio.panel.receiveShake")}</span>
          </label>
          <p className="panel-note">{t("audio.panel.localOnly")}</p>
          <label className="panel-slider">
            <span>
              {t("audio.panel.masterVolume")}{" "}
              <b data-testid="valor-volume-geral">
                {Math.round(audio.masterVolume * 100)}%
              </b>
            </span>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={Math.round(audio.masterVolume * 100)}
              data-testid="volume-geral"
              onChange={(event) =>
                adjustMasterVolume(Number(event.target.value) / 100)
              }
            />
          </label>
        </div>
      </div>
    </section>,
    portalTarget,
  );
}
