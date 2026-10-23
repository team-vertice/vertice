import "@/components/Painel.css";
import { useEffect, useState } from "react";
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
  /** Retângulo do botão que abriu o painel; nulo quando ele está fechado. */
  ancora: DOMRect | null;
  aoFechar: () => void;
}

/** O controle mostra porcentagem; por baixo o limiar é amplitude de 0 a 1. */
function descreverSensibilidade(valor: number): string {
  return valor > 0 ? `${Math.round(valor * 100)}%` : "sempre aberto";
}

/** Aparelho guardado que não está plugado agora aparece como o padrão — e a
 *  escolha continua guardada, para valer de novo quando ele voltar. */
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
  return (
    <label className="panel-select">
      <span>{rotulo}</span>
      <select
        value={escolhaVisivel(valor, lista)}
        data-testid={testId}
        onChange={(evento) => aoEscolher(evento.target.value)}
      >
        <option value="">Padrão do sistema</option>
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
          ? `Mix-minus ativo — ${cancelador?.confiavel ? "cancelando" : "ainda estimando"} o próprio som.`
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
      aria-label="Ajustes de áudio"
      style={estilo}
      data-testid="painel-de-audio"
    >
      <div className="panel-group">
        <h3>Meu microfone</h3>
        <p className="panel-note">isto muda o que os outros ouvem de você</p>
        <SeletorDeDispositivo
          rotulo="Microfone"
          testId="dispositivo-microfone"
          valor={audio.microfoneId}
          lista={dispositivos.microfones}
          aoEscolher={(id) => void trocarMicrofone(id)}
        />
        <label className="panel-slider">
          <span>
            Ganho{" "}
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
            Sensibilidade{" "}
            <b data-testid="valor-sensibilidade">
              {descreverSensibilidade(audio.sensibilidade)}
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
          <span>Cancelamento de ruído</span>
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
          <span>Cancelamento de eco</span>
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
          <span>Ganho automático</span>
        </label>
      </div>

      <div className="panel-group">
        <h3>Transmissão</h3>
        <label className="panel-check">
          <input
            type="checkbox"
            checked={audio.protecaoExtra}
            data-testid="protecao-de-retorno"
            onChange={(evento) =>
              audio.definirProtecaoExtra(evento.target.checked)
            }
          />
          <span>Cortar o som compartilhado quando o app tocar</span>
        </label>
        <p className="panel-note">
          Ligue se quem assiste escutar a própria voz voltando.
        </p>
        {diagnostico && (
          <p className="panel-note" data-testid="diagnostico-de-audio">
            {diagnostico}
          </p>
        )}
        {/* Quando alguém não conecta, é aqui que se descobre o porquê: sem
            TURN, duas redes restritas não se alcançam. */}
        <p className="panel-note" data-testid="situacao-do-turn">
          {turn
            ? "Conexão com TURN configurado."
            : "Conexão com STURN configurado."}
        </p>
      </div>

      <div className="panel-group">
        <h3>Como o áudio está rodando</h3>
        <p className="panel-note" data-testid="numeros-do-audio">
          {numeros?.contexto
            ? `reprodução em ${(numeros.contexto.taxa / 1000).toFixed(1)} kHz`
            : "reprodução ainda não iniciada"}
          {numeros?.microfone &&
            ` · microfone em ${((numeros.microfone.taxa ?? 0) / 1000).toFixed(1)} kHz`}
          {numeros?.transmissao &&
            ` · transmissão em ${((numeros.transmissao.taxa ?? 0) / 1000).toFixed(1)} kHz, ${
              numeros.transmissao.canais === 2 ? "estéreo" : "mono"
            }`}
        </p>
        {numeros?.contexto &&
          numeros.microfone?.taxa &&
          numeros.microfone.taxa !== numeros.contexto.taxa && (
            <p className="panel-note" data-testid="alerta-de-taxa">
              O microfone e a reprodução estão em taxas diferentes: o som é
              reamostrado e pode soar metálico. Feche e abra o aplicativo depois
              de escolher o fone ou a saída de áudio.
            </p>
          )}
      </div>

      <div className="panel-group">
        <h3>O que eu ouço</h3>
        <SeletorDeDispositivo
          rotulo="Saída de som"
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
          <span>Avisos sonoros (entrar, sair, microfone, tela)</span>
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
          <span>Receber “chamar atenção” (a tela treme e toca um som)</span>
        </label>
        <p className="panel-note">só nesta máquina; ninguém mais é afetado</p>
        <label className="panel-slider">
          <span>
            Volume geral{" "}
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
