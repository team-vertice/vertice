import "./ScreenSelector.css";
import "@/components/Panel.css";
import { useTranslation } from "react-i18next";
import { startStreaming } from "@/lib/runtime";
import { useStreaming } from "@/stores/streaming";

const resolutions = [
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

const frameRates = [
  { valor: 15, rotuloKey: "share.frames.15" },
  { valor: 30, rotuloKey: "share.frames.30" },
  { valor: 60, rotuloKey: "share.frames.60" },
] as const;

export function ScreenSelector() {
  const { t } = useTranslation();
  const state = useStreaming();
  if (!state.selectorOpen) return null;

  const sources = state.sources.filter(
    (fonte) => fonte.kind === state.sourceType,
  );

  const confirm = () => {
    if (!state.selectedSource) return;
    state.closeSelector();
    void startStreaming();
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
          onClick={state.closeSelector}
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
          {(["screen", "window"] as const).map((type) => (
            <button
              key={type}
              type="button"
              role="tab"
              aria-selected={state.sourceType === type}
              className={`share-tab ${state.sourceType === type ? "active" : ""}`}
              data-testid={`aba-${type}`}
              onClick={() => state.setSourceType(type)}
            >
              {type === "screen" ? t("share.screens") : t("share.windows")}
            </button>
          ))}
        </div>

        <div
          className="share-sources"
          role="listbox"
          aria-label={t("share.sources")}
          tabIndex={0}
        >
          {sources.map((source) => (
            <button
              key={source.id}
              type="button"
              role="option"
              aria-selected={state.selectedSource === source.id}
              className={`share-source ${state.selectedSource === source.id ? "active" : ""}`}
              data-testid={`fonte-${source.id}`}
              onClick={() => state.selectSource(source.id)}
              onDoubleClick={confirm}
            >
              {source.thumbnail && <img src={source.thumbnail} alt="" />}
              <span>{source.name}</span>
            </button>
          ))}
          {sources.length === 0 && (
            <p className="share-empty">{t("share.empty")}</p>
          )}
        </div>

        <div className="share-audio share-quality">
          <label className="share-output">
            <span>{t("share.resolution")}</span>
            <select
              value={state.quality.altura}
              data-testid="resolucao"
              onChange={(event) =>
                state.setQuality({
                  ...state.quality,
                  altura: Number(event.target.value),
                })
              }
            >
              {resolutions.map((item) => (
                <option key={item.valor} value={item.valor}>
                  {t(item.rotuloKey)}
                </option>
              ))}
            </select>
          </label>
          <label className="share-output">
            <span>{t("share.audioQuality")}</span>
            <select
              value={state.quality.audio}
              data-testid="bitrate-do-audio"
              onChange={(event) =>
                state.setQuality({
                  ...state.quality,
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
              value={state.quality.fps}
              data-testid="taxa-de-quadros"
              onChange={(event) =>
                state.setQuality({
                  ...state.quality,
                  fps: Number(event.target.value),
                })
              }
            >
              {frameRates.map((item) => (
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
              checked={state.withAudio}
              disabled={!state.audioAvailable}
              data-testid="com-audio"
              onChange={(event) =>
                state.setWithAudio(event.target.checked)
              }
            />
            <span className="share-switch-track" aria-hidden="true">
              <i />
            </span>
            <span className="share-switch-text">
              <strong>{t("share.systemAudio")}</strong>
              <small data-testid="nota-do-audio">
                {!state.audioAvailable
                  ? t("share.audioUnavailable")
                  : state.audioExcludesSelf
                    ? t("share.audioWithoutCall")
                    : t("share.audioWithCut")}
              </small>
            </span>
          </label>
          {state.withAudio && state.outputs.length > 0 && (
            <label className="share-output">
              <span>{t("share.capturedOutput")}</span>
              <select
                value={state.selectedOutput ?? ""}
                data-testid="saida-de-audio"
                onChange={(event) => state.setOutput(event.target.value)}
              >
                {state.outputs.map((output) => (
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
            onClick={state.closeSelector}
          >
            {t("share.cancel")}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!state.selectedSource}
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
