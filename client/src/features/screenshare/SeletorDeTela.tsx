import "./SeletorDeTela.css";
import "@/components/Painel.css";
import { iniciarTransmissao } from "@/lib/runtime";
import { useTransmissao } from "@/stores/transmissao";

const resolucoes = [
  { valor: 720, rotulo: "720p — leve na rede" },
  { valor: 1080, rotulo: "1080p — equilibrado" },
  { valor: 1440, rotulo: "1440p — mais nítido" },
  { valor: 0, rotulo: "Nativa da tela" },
];

const bitrates = [
  { valor: 64_000, rotulo: "64 kbps — voz e chamadas" },
  { valor: 128_000, rotulo: "128 kbps — geral" },
  { valor: 256_000, rotulo: "256 kbps — música" },
];

const quadros = [
  { valor: 15, rotulo: "15 fps — leitura e código" },
  { valor: 30, rotulo: "30 fps — uso geral" },
  { valor: 60, rotulo: "60 fps — vídeo e jogos" },
];

export function SeletorDeTela() {
  const estado = useTransmissao();
  if (!estado.seletorAberto) return null;

  const fontes = estado.fontes.filter(
    (fonte) => fonte.kind === estado.tipoDeFonte,
  );

  const confirmar = () => {
    if (!estado.fonteEscolhida) return;
    estado.fecharSeletor();
    void iniciarTransmissao();
  };

  return (
    <div className="modal-backdrop">
      <section
        className="modal share-modal"
        role="dialog"
        aria-modal="true"
        aria-label="O que você quer mostrar?"
        data-testid="seletor-de-tela"
      >
        <button
          type="button"
          className="modal-close"
          aria-label="Fechar seletor"
          data-testid="fechar-seletor"
          onClick={estado.fecharSeletor}
        >
          {"×"}
        </button>
        <span className="eyebrow">compartilhar</span>
        <h2>O que você quer mostrar?</h2>

        <div className="share-tabs" role="tablist" aria-label="Tipo de fonte">
          {(["screen", "window"] as const).map((tipo) => (
            <button
              key={tipo}
              type="button"
              role="tab"
              aria-selected={estado.tipoDeFonte === tipo}
              className={`share-tab ${estado.tipoDeFonte === tipo ? "active" : ""}`}
              data-testid={`aba-${tipo}`}
              onClick={() => estado.definirTipoDeFonte(tipo)}
            >
              {tipo === "screen" ? "Telas" : "Janelas"}
            </button>
          ))}
        </div>

        <div
          className="share-sources"
          role="listbox"
          aria-label="Fontes disponíveis"
          tabIndex={0}
        >
          {fontes.map((fonte) => (
            <button
              key={fonte.id}
              type="button"
              role="option"
              aria-selected={estado.fonteEscolhida === fonte.id}
              className={`share-source ${estado.fonteEscolhida === fonte.id ? "active" : ""}`}
              data-testid={`fonte-${fonte.id}`}
              onClick={() => estado.escolherFonte(fonte.id)}
              onDoubleClick={confirmar}
            >
              {fonte.thumbnail && <img src={fonte.thumbnail} alt="" />}
              <span>{fonte.name}</span>
            </button>
          ))}
          {fontes.length === 0 && <p className="share-empty">nada por aqui</p>}
        </div>

        <div className="share-audio share-quality">
          <label className="share-output">
            <span>Resolução</span>
            <select
              value={estado.qualidade.altura}
              data-testid="resolucao"
              onChange={(evento) =>
                estado.definirQualidade({
                  ...estado.qualidade,
                  altura: Number(evento.target.value),
                })
              }
            >
              {resolucoes.map((item) => (
                <option key={item.valor} value={item.valor}>
                  {item.rotulo}
                </option>
              ))}
            </select>
          </label>
          <label className="share-output">
            <span>Qualidade do som</span>
            <select
              value={estado.qualidade.audio}
              data-testid="bitrate-do-audio"
              onChange={(evento) =>
                estado.definirQualidade({
                  ...estado.qualidade,
                  audio: Number(evento.target.value),
                })
              }
            >
              {bitrates.map((item) => (
                <option key={item.valor} value={item.valor}>
                  {item.rotulo}
                </option>
              ))}
            </select>
          </label>
          <label className="share-output">
            <span>Taxa de quadros</span>
            <select
              value={estado.qualidade.fps}
              data-testid="taxa-de-quadros"
              onChange={(evento) =>
                estado.definirQualidade({
                  ...estado.qualidade,
                  fps: Number(evento.target.value),
                })
              }
            >
              {quadros.map((item) => (
                <option key={item.valor} value={item.valor}>
                  {item.rotulo}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="share-audio">
          <label className="share-switch">
            <input
              type="checkbox"
              checked={estado.comAudio}
              disabled={!estado.audioDisponivel}
              data-testid="com-audio"
              onChange={(evento) =>
                estado.definirComAudio(evento.target.checked)
              }
            />
            <span className="share-switch-track" aria-hidden="true">
              <i />
            </span>
            <span className="share-switch-text">
              <strong>Áudio do sistema</strong>
              <small data-testid="nota-do-audio">
                {!estado.audioDisponivel
                  ? "não disponível nesta máquina"
                  : estado.audioExcluiProprio
                    ? "o som do PC vai junto, sem o áudio da chamada"
                    : "o som do PC vai junto; o áudio da chamada é cortado para não dar eco"}
              </small>
            </span>
          </label>
          {estado.comAudio && estado.saidas.length > 0 && (
            <label className="share-output">
              <span>Saída capturada</span>
              <select
                value={estado.saidaEscolhida ?? ""}
                data-testid="saida-de-audio"
                onChange={(evento) => estado.definirSaida(evento.target.value)}
              >
                {estado.saidas.map((saida) => (
                  <option key={saida.id} value={saida.id}>
                    {saida.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="share-actions">
          <button
            type="button"
            className="secondary-button"
            data-testid="cancelar-compartilhamento"
            onClick={estado.fecharSeletor}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!estado.fonteEscolhida}
            data-testid="confirmar-compartilhamento"
            onClick={confirmar}
          >
            Compartilhar
          </button>
        </div>
      </section>
    </div>
  );
}
