import "./SeletorDeTela.css";
import "@/components/Painel.css";
import { useTranslation } from "react-i18next";
import { iniciarTransmissao } from "@/lib/runtime";
import { useTransmissao } from "@/stores/transmissao";

const resolucoes = [
  { valor: 720, rotuloKey: "share.resolutions.720" },
  { valor: 1080, rotuloKey: "share.resolutions.1080" },
  { valor: 1440, rotuloKey: "share.resolutions.1440" },
  { valor: 0, rotuloKey: "share.resolutions.native" },
] as const;

const bitrates = [
  { valor: 64_000, rotuloKey: "share.bitrates.64" },
  { valor: 128_000, rotuloKey: "share.bitrates.128" },
  { valor: 256_000, rotuloKey: "share.bitrates.256" },
] as const;

const quadros = [
  { valor: 15, rotuloKey: "share.frames.15" },
  { valor: 30, rotuloKey: "share.frames.30" },
  { valor: 60, rotuloKey: "share.frames.60" },
] as const;

export function SeletorDeTela() {
  const { t } = useTranslation();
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
        aria-label={t("share.title")}
        data-testid="seletor-de-tela"
      >
        <button
          type="button"
          className="modal-close"
          aria-label={t("share.close")}
          data-testid="fechar-seletor"
          onClick={estado.fecharSeletor}
        >
          {"×"}
        </button>
        <span className="eyebrow">{t("share.eyebrow")}</span>
        <h2>{t("share.title")}</h2>

        <div
          className="share-tabs"
          role="tablist"
          aria-label={t("share.sourceType")}
        >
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
              {tipo === "screen" ? t("share.screens") : t("share.windows")}
            </button>
          ))}
        </div>

        <div
          className="share-sources"
          role="listbox"
          aria-label={t("share.sources")}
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
          {fontes.length === 0 && (
            <p className="share-empty">{t("share.empty")}</p>
          )}
        </div>

        <div className="share-audio share-quality">
          <label className="share-output">
            <span>{t("share.resolution")}</span>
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
                  {t(item.rotuloKey)}
                </option>
              ))}
            </select>
          </label>
          <label className="share-output">
            <span>{t("share.audioQuality")}</span>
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
                  {t(item.rotuloKey)}
                </option>
              ))}
            </select>
          </label>
          <label className="share-output">
            <span>{t("share.frameRate")}</span>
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
                  {t(item.rotuloKey)}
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
              <strong>{t("share.systemAudio")}</strong>
              <small data-testid="nota-do-audio">
                {!estado.audioDisponivel
                  ? t("share.audioUnavailable")
                  : estado.audioExcluiProprio
                    ? t("share.audioWithoutCall")
                    : t("share.audioWithCut")}
              </small>
            </span>
          </label>
          {estado.comAudio && estado.saidas.length > 0 && (
            <label className="share-output">
              <span>{t("share.capturedOutput")}</span>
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
            {t("share.cancel")}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!estado.fonteEscolhida}
            data-testid="confirmar-compartilhamento"
            onClick={confirmar}
          >
            {t("share.share")}
          </button>
        </div>
      </section>
    </div>
  );
}
