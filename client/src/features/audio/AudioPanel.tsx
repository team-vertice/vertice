import "@/components/Panel.css";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  temTurn,
  diagnosticoDeAudio,
  ajustarGanhoDoMicrofone,
  ajustarSensibilidade,
  ajustarVolumeGeral,
  estadoDaProtecao,
  trocarMicrofone,
  trocarModoDeSupressao,
  trocarPreferenciasDoMicrofone,
  trocarSaida,
} from "@/lib/runtime";
import { noiseModeAvailable } from "@/lib/noise";
import { EXPERIMENTO_AUDIO } from "@/config";
import { useAudio } from "@/stores/audio";
import { type Device, useDevices } from "./useDevices";
import { useMicrophoneLevel } from "./useMicrophoneLevel";

interface Props {
  /**
 * Rectangle of the button that opened the panel; null when it is closed.
 */
  ancora: DOMRect | null;
  aoFechar: () => void;
  /** The call controls travel with the drawer, at its top. */
  controles?: ReactNode;
}

/**
 * The control shows percentage; below the threshold is range from 0 to 1.
 */
function descreverSensibilidade(value: number, sempreAberto: string): string {
  return value > 0 ? `${Math.round(value * 100)}%` : sempreAberto;
}

/**
 * Stored device that is not plugged in now appears as the default — and the
 *  choice remains saved, to be valid again when he returns.
 */
const escolhaVisivel = (id: string, list: Device[]): string =>
  list.some((device) => device.id === id) ? id : "";

function SeletorDeDispositivo({
  rotulo,
  testId,
  valor: value,
  lista: list,
  aoEscolher,
}: {
  rotulo: string;
  testId: string;
  valor: string;
  lista: Device[];
  aoEscolher: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <label className="panel-select">
      <span>{rotulo}</span>
      <select
        value={escolhaVisivel(value, list)}
        data-testid={testId}
        onChange={(event) => aoEscolher(event.target.value)}
      >
        <option value="">{t("audio.panel.systemDefault")}</option>
        {list.map((device) => (
          <option key={device.id} value={device.id}>
            {device.nome}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PainelDeAudio({ ancora, aoFechar, controles }: Props) {
  const { t } = useTranslation();
  const aberto = Boolean(ancora);
  const audio = useAudio();
  const level = useMicrophoneLevel(aberto && !audio.mudo);
  const dispositivos = useDevices(aberto);
  const [diagnostico, setDiagnostico] = useState("");
  const [numeros, setNumeros] = useState<ReturnType<
    typeof diagnosticoDeAudio
  > | null>(null);
  const [turn, setTurn] = useState(false);
  const [montado, setMontado] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [centroDoDock, setCentroDoDock] = useState<number | null>(null);

  // Fullscreen is drawn only inside the fullscreen element. The drawer lives in
  // a portal, so it has to follow that element to remain visible.
  const [alvoDoPortal, setAlvoDoPortal] = useState<HTMLElement>(() =>
    document.fullscreenElement instanceof HTMLElement &&
    document.fullscreenElement.classList.contains("main-content")
      ? document.fullscreenElement
      : document.body,
  );

  useEffect(() => {
    const sincronizar = () => {
      const cheio = document.fullscreenElement;
      setAlvoDoPortal(
        cheio instanceof HTMLElement && cheio.classList.contains("main-content")
          ? cheio
          : document.body,
      );
    };
    document.addEventListener("fullscreenchange", sincronizar);
    return () => document.removeEventListener("fullscreenchange", sincronizar);
  }, []);

  // The drawer opens over the control dock: it follows the dock's center, which
  // moves with the stage (and with the window) instead of staying at the right
  // edge of the screen.
  useEffect(() => {
    if (!aberto) return;
    const medir = () => {
      const puxador = document.querySelector<HTMLElement>(
        ".app-shell .main-content > .call-controls .control-dock .audio-drawer-pull",
      );
      const retangulo = puxador?.getBoundingClientRect();
      setCentroDoDock(
        retangulo ? retangulo.left + retangulo.width / 2 : null,
      );
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [aberto]);

  // Close keeps the drawer mounted for the exit animation; opening cancels a
  // pending exit if the person reopens it quickly.
  useEffect(() => {
    if (aberto) {
      setMontado(true);
      setSaindo(false);
      return;
    }
    if (!montado) return;
    setSaindo(true);
    const reduzido =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(
      () => {
        setMontado(false);
        setSaindo(false);
      },
      reduzido ? 0 : 220,
    );
    return () => window.clearTimeout(id);
  }, [aberto, montado]);

  useEffect(() => {
    if (!aberto) return;
    const update = () => {
      const { cancelador, cancellationActive } = estadoDaProtecao();
      setDiagnostico(
        cancellationActive
          ? t("audio.panel.mixMinusActive", {
              estado: cancelador?.confiavel
                ? t("audio.panel.cancelling")
                : t("audio.panel.estimating"),
            })
          : "",
      );
      setNumeros(diagnosticoDeAudio());
      setTurn(temTurn());
    };
    update();
    const id = setInterval(update, 1500);
    return () => clearInterval(id);
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") aoFechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aberto, aoFechar]);

  if (!montado) return null;

  return createPortal(
    <section
      className={`audio-drawer${saindo ? " is-closing" : ""}`}
      role="dialog"
      aria-label={t("audio.panel.title")}
      data-testid="painel-de-audio"
      style={
        centroDoDock === null
          ? undefined
          : ({ "--drawer-centro": `${centroDoDock}px` } as CSSProperties)
      }
    >
      <button
        type="button"
        className="audio-drawer-pull is-drawer"
        aria-label={t("audio.panel.close")}
        title={t("audio.panel.close")}
        data-testid="fechar-painel-de-audio"
        onClick={aoFechar}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 15 6-6 6 6" />
        </svg>
      </button>
      {controles ? <div className="audio-drawer-controls">{controles}</div> : null}
      <div className="audio-drawer-body">
        <div className="panel-group">
          <h3>{t("audio.panel.myMic")}</h3>
          <p className="panel-note">{t("audio.panel.myMicNote")}</p>
          <SeletorDeDispositivo
            rotulo={t("audio.panel.microphone")}
            testId="dispositivo-microfone"
            valor={audio.microfoneId}
            lista={dispositivos.microfones}
            aoEscolher={(id) => void trocarMicrofone(id)}
          />
          <label className="panel-slider">
            <span>
              {t("audio.panel.gain")}{" "}
              <b data-testid="valor-ganho">
                {Math.round(audio.ganhoDoMicrofone * 100)}%
              </b>
            </span>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={Math.round(audio.ganhoDoMicrofone * 100)}
              data-testid="ganho-do-microfone"
              onChange={(event) =>
                ajustarGanhoDoMicrofone(Number(event.target.value) / 100)
              }
            />
          </label>
          <label className="panel-slider">
            <span>
              {t("audio.panel.sensitivity")}{" "}
              <b data-testid="valor-sensibilidade">
                {descreverSensibilidade(
                  audio.sensibilidade,
                  t("audio.panel.alwaysOpen"),
                )}
              </b>
            </span>
            <input
              type="range"
              min={0}
              max={30}
              step={1}
              value={Math.round(audio.sensibilidade * 100)}
              data-testid="sensibilidade"
              onChange={(event) =>
                ajustarSensibilidade(Number(event.target.value) / 100)
              }
            />
            <span className="mic-meter">
              <i
                className={
                  audio.sensibilidade <= 0 || level >= audio.sensibilidade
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
                  aria-checked={audio.supressaoDeRuido === mode}
                  className={`noise-mode${audio.supressaoDeRuido === mode ? " is-active" : ""}`}
                  data-testid={`supressao-${mode}`}
                  disabled={disabled}
                  title={
                    disabled
                      ? t("audio.panel.rnnoiseUnavailable")
                      : t(`audio.panel.noiseMode.${mode}`)
                  }
                  onClick={() => void trocarModoDeSupressao(mode)}
                >
                  {t(`audio.panel.noiseMode.${mode}`)}
                </button>
              );
            })}
          </div>
          <label className="panel-check">
            <input
              type="checkbox"
              checked={audio.preferenciasDoMicrofone.echoCancellation}
              data-testid="cancelamento-de-eco"
              onChange={(event) =>
                void trocarPreferenciasDoMicrofone({
                  echoCancellation: event.target.checked,
                })
              }
            />
            <span>{t("audio.panel.echoCancellation")}</span>
          </label>
          {!EXPERIMENTO_AUDIO.semGanhoAutomatico && (
            <label className="panel-check">
              <input
                type="checkbox"
                checked={audio.preferenciasDoMicrofone.autoGainControl}
                data-testid="ganho-automatico"
                onChange={(event) =>
                  void trocarPreferenciasDoMicrofone({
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
              checked={audio.protecaoExtra}
              data-testid="protecao-de-retorno"
              onChange={(event) =>
                audio.definirProtecaoExtra(event.target.checked)
              }
            />
            <span>{t("audio.panel.cutSharedSound")}</span>
          </label>
          <p className="panel-note">{t("audio.panel.cutSharedHint")}</p>
          {diagnostico && (
            <p className="panel-note" data-testid="diagnostico-de-audio">
              {diagnostico}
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
          <p className="panel-note" data-testid="numeros-do-audio">
            {numeros?.contexto
              ? t("audio.panel.playbackAt", {
                  taxa: (numeros.contexto.taxa / 1000).toFixed(1),
                })
              : t("audio.panel.playbackNotStarted")}
            {numeros?.microfone &&
              ` · ${t("audio.panel.micAt", {
                taxa: ((numeros.microfone.taxa ?? 0) / 1000).toFixed(1),
              })}`}
            {numeros?.transmissao &&
              ` · ${t("audio.panel.streamAt", {
                taxa: ((numeros.transmissao.taxa ?? 0) / 1000).toFixed(1),
                canais:
                  numeros.transmissao.canais === 2
                    ? t("audio.panel.stereo")
                    : t("audio.panel.mono"),
              })}`}
          </p>
          {numeros?.contexto &&
            numeros.microfone?.taxa &&
            numeros.microfone.taxa !== numeros.contexto.taxa && (
              <p className="panel-note" data-testid="alerta-de-taxa">
                {t("audio.panel.rateMismatch")}
              </p>
            )}
        </div>

        <div className="panel-group">
          <h3>{t("audio.panel.whatIHear")}</h3>
          <SeletorDeDispositivo
            rotulo={t("audio.panel.output")}
            testId="dispositivo-saida"
            valor={audio.saidaId}
            lista={dispositivos.saidas}
            aoEscolher={(id) => void trocarSaida(id)}
          />
          <label className="panel-check">
            <input
              type="checkbox"
              checked={audio.avisosSonoros}
              data-testid="avisos-sonoros"
              onChange={(event) =>
                audio.definirAvisosSonoros(event.target.checked)
              }
            />
            <span>{t("audio.panel.soundAlerts")}</span>
          </label>
          <label className="panel-check">
            <input
              type="checkbox"
              checked={audio.receberShake}
              data-testid="receber-shake"
              onChange={(event) =>
                audio.definirReceberShake(event.target.checked)
              }
            />
            <span>{t("audio.panel.receiveShake")}</span>
          </label>
          <p className="panel-note">{t("audio.panel.localOnly")}</p>
          <label className="panel-slider">
            <span>
              {t("audio.panel.masterVolume")}{" "}
              <b data-testid="valor-volume-geral">
                {Math.round(audio.volumeGeral * 100)}%
              </b>
            </span>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={Math.round(audio.volumeGeral * 100)}
              data-testid="volume-geral"
              onChange={(event) =>
                ajustarVolumeGeral(Number(event.target.value) / 100)
              }
            />
          </label>
        </div>
      </div>
    </section>,
    alvoDoPortal,
  );
}
