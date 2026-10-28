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
  const state = useTransmissao();
  if (!state.seletorAberto) return null;

  const fontes = state.fontes.filter(
    (fonte) => fonte.kind === state.tipoDeFonte,
  );

  const confirm = () => {
    if (!state.fonteEscolhida) return;
    state.fecharSeletor();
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
          onClick={state.fecharSeletor}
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
              aria-selected={state.tipoDeFonte === tipo}
              className={`share-tab ${state.tipoDeFonte === tipo ? "active" : ""}`}
              data-testid={`aba-${tipo}`}
              onClick={() => state.definirTipoDeFonte(tipo)}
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
              aria-selected={state.fonteEscolhida === fonte.id}
              className={`share-source ${state.fonteEscolhida === fonte.id ? "active" : ""}`}
              data-testid={`fonte-${fonte.id}`}
              onClick={() => state.escolherFonte(fonte.id)}
              onDoubleClick={confirm}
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
              value={state.qualidade.altura}
              data-testid="resolucao"
              onChange={(event) =>
                state.definirQualidade({
                  ...state.qualidade,
                  altura: Number(event.target.value),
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
              value={state.qualidade.audio}
              data-testid="bitrate-do-audio"
              onChange={(event) =>
                state.definirQualidade({
                  ...state.qualidade,
                  audio: Number(event.target.value),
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
              value={state.qualidade.fps}
              data-testid="taxa-de-quadros"
              onChange={(event) =>
                state.definirQualidade({
                  ...state.qualidade,
                  fps: Number(event.target.value),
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
              checked={state.comAudio}
              disabled={!state.audioDisponivel}
              data-testid="com-audio"
              onChange={(event) =>
                state.definirComAudio(event.target.checked)
              }
            />
            <span className="share-switch-track" aria-hidden="true">
              <i />
            </span>
            <span className="share-switch-text">
              <strong>{t("share.systemAudio")}</strong>
              <small data-testid="nota-do-audio">
                {!state.audioDisponivel
                  ? t("share.audioUnavailable")
                  : state.audioExcluiProprio
                    ? t("share.audioWithoutCall")
                    : t("share.audioWithCut")}
              </small>
            </span>
          </label>
          {state.comAudio && state.saidas.length > 0 && (
            <label className="share-output">
              <span>{t("share.capturedOutput")}</span>
              <select
                value={state.saidaEscolhida ?? ""}
                data-testid="saida-de-audio"
                onChange={(event) => state.definirSaida(event.target.value)}
              >
                {state.saidas.map((output) => (
                  <option key={output.id} value={output.id}>
                    {output.name}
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
            onClick={state.fecharSeletor}
          >
            {t("share.cancel")}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!state.fonteEscolhida}
            data-testid="confirmar-compartilhamento"
            onClick={confirm}
          >
            {t("share.share")}
          </button>
        </div>
      </section>
    </div>
  );
}
