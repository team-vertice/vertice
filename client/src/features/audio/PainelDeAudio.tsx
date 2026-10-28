import "@/components/Painel.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  temTurn,
  diagnosticoDeAudio,
  ajustarGanhoDoMicrofone,
  ajustarSensibilidade,
  ajustarVolumeGeral,
  estadoDaProtecao,
  trocarMicrofone,
  trocarPreferenciasDoMicrofone,
  trocarSaida,
} from "@/lib/runtime";
import { usePainelFlutuante } from "@/hooks/usePainelFlutuante";
import { useAudio } from "@/stores/audio";
import { type Dispositivo, useDispositivos } from "./useDispositivos";
import { useNivelDoMicrofone } from "./useNivelDoMicrofone";

interface Props {
  /**
 * Rectangle of the button that opened the panel; null when it is closed.
 */
  ancora: DOMRect | null;
  aoFechar: () => void;
}

/**
 * The control shows percentage; below the threshold is range from 0 to 1.
 */
function descreverSensibilidade(valor: number, sempreAberto: string): string {
  return valor > 0 ? `${Math.round(valor * 100)}%` : sempreAberto;
}

/**
 * Stored device that is not plugged in now appears as the default — and the
 *  choice remains saved, to be valid again when he returns.
 */
const escolhaVisivel = (id: string, lista: Dispositivo[]): string =>
  lista.some((dispositivo) => dispositivo.id === id) ? id : "";

function SeletorDeDispositivo({
  rotulo,
  testId,
  valor,
  lista,
  aoEscolher,
}: {
  rotulo: string;
  testId: string;
  valor: string;
  lista: Dispositivo[];
  aoEscolher: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <label className="panel-select">
      <span>{rotulo}</span>
      <select
        value={escolhaVisivel(valor, lista)}
        data-testid={testId}
        onChange={(evento) => aoEscolher(evento.target.value)}
      >
        <option value="">{t("audio.panel.systemDefault")}</option>
        {lista.map((dispositivo) => (
          <option key={dispositivo.id} value={dispositivo.id}>
            {dispositivo.nome}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PainelDeAudio({ ancora, aoFechar }: Props) {
  const { t } = useTranslation();
  const aberto = Boolean(ancora);
  const audio = useAudio();
  const { painel, estilo } = usePainelFlutuante<HTMLElement>(ancora, aoFechar);
  const nivel = useNivelDoMicrofone(aberto && !audio.mudo);
  const dispositivos = useDispositivos(aberto);
  const [diagnostico, setDiagnostico] = useState("");
  const [numeros, setNumeros] = useState<ReturnType<
    typeof diagnosticoDeAudio
  > | null>(null);
  const [turn, setTurn] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    const atualizar = () => {
      const { cancelador, cancelamentoAtivo } = estadoDaProtecao();
      setDiagnostico(
        cancelamentoAtivo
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
    atualizar();
    const id = setInterval(atualizar, 1500);
    return () => clearInterval(id);
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") aoFechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aberto, aoFechar]);

  if (!aberto) return null;

  return (
    <section
      ref={painel}
      className="floating-panel audio-panel"
      role="dialog"
      aria-label={t("audio.panel.title")}
      style={estilo}
      data-testid="painel-de-audio"
    >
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
            onChange={(evento) =>
              ajustarGanhoDoMicrofone(Number(evento.target.value) / 100)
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
            onChange={(evento) =>
              ajustarSensibilidade(Number(evento.target.value) / 100)
            }
          />
          <span className="mic-meter">
            <i
              className={
                audio.sensibilidade <= 0 || nivel >= audio.sensibilidade
                  ? "passando"
                  : ""
              }
              style={{ width: `${Math.min(100, nivel * 140)}%` }}
              data-testid="nivel-do-microfone"
            />
          </span>
        </label>
        <label className="panel-check">
          <input
            type="checkbox"
            checked={audio.preferenciasDoMicrofone.noiseSuppression}
            data-testid="cancelamento-de-ruido"
            onChange={(evento) =>
              void trocarPreferenciasDoMicrofone({
                noiseSuppression: evento.target.checked,
              })
            }
          />
          <span>{t("audio.panel.noiseSuppression")}</span>
        </label>
        <label className="panel-check">
          <input
            type="checkbox"
            checked={audio.preferenciasDoMicrofone.echoCancellation}
            data-testid="cancelamento-de-eco"
            onChange={(evento) =>
              void trocarPreferenciasDoMicrofone({
                echoCancellation: evento.target.checked,
              })
            }
          />
          <span>{t("audio.panel.echoCancellation")}</span>
        </label>
        <label className="panel-check">
          <input
            type="checkbox"
            checked={audio.preferenciasDoMicrofone.autoGainControl}
            data-testid="ganho-automatico"
            onChange={(evento) =>
              void trocarPreferenciasDoMicrofone({
                autoGainControl: evento.target.checked,
              })
            }
          />
          <span>{t("audio.panel.autoGain")}</span>
        </label>
      </div>

      <div className="panel-group">
        <h3>{t("audio.panel.broadcast")}</h3>
        <label className="panel-check">
          <input
            type="checkbox"
            checked={audio.protecaoExtra}
            data-testid="protecao-de-retorno"
            onChange={(evento) =>
              audio.definirProtecaoExtra(evento.target.checked)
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
            onChange={(evento) =>
              audio.definirAvisosSonoros(evento.target.checked)
            }
          />
          <span>{t("audio.panel.soundAlerts")}</span>
        </label>
        <label className="panel-check">
          <input
            type="checkbox"
            checked={audio.receberShake}
            data-testid="receber-shake"
            onChange={(evento) =>
              audio.definirReceberShake(evento.target.checked)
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
            onChange={(evento) =>
              ajustarVolumeGeral(Number(evento.target.value) / 100)
            }
          />
        </label>
      </div>
    </section>
  );
}
