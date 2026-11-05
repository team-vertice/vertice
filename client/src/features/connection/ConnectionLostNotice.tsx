import "./ConnectionLostNotice.css";
import "@/components/Modal.css";
import "@/styles/actions.css";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { appNativoAndroid } from "@/lib/native/background";
import { reconectarAgora } from "@/lib/runtime";
import { enderecoHttpDoServidor } from "@/lib/signaling/client";
import { esquecerServidor } from "@/lib/server-url";
import { useCall } from "@/stores/call";

/**
 * The server stopped answering and the automatic retries exhausted the call.
 * In the browser there is only "try again": the page itself came from the
 * server. On the desktop the app can also change the address or bring up the
 * embedded server, which is the way back when the configured one is down.
 */
export function AvisoDeServidorFora() {
  const { t } = useTranslation();
  const situacao = useCall((state) => state.situacao);
  const incompatibilidade = useCall((state) => state.incompatibilidade);
  const ponte = getDesktopBridge();
  const nativoAndroid = appNativoAndroid();

  const offline = situacao === "sem-conexao" && !incompatibilidade;
  const [endereco, setEndereco] = useState("");
  const [emUso, setEmUso] = useState("");
  const [embutido, setEmbutido] = useState(false);
  const [trocando, setTrocando] = useState(false);
  const [iniciando, setIniciando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!offline || !ponte) return;
    let ativo = true;
    void ponte
      .servidor()
      .then((data) => {
        if (!ativo) return;
        setEmUso(data.emUso);
        setEndereco(data.configurado ?? "");
        setEmbutido(data.embutido);
      })
      .catch(() => {
        /* the address in use is enough to explain the screen */
      });
    return () => {
      ativo = false;
    };
  }, [offline, ponte]);

  // Each new outage starts clean; a failure from the previous one must not
  // reappear when the screen is opened again.
  useEffect(() => {
    if (!offline) return;
    setTrocando(false);
    setIniciando(false);
    setErro(null);
  }, [offline]);

  if (!offline) return null;

  const exibido =
    emUso ||
    (nativoAndroid
      ? enderecoHttpDoServidor()
      : typeof window === "undefined"
        ? ""
        : window.location.host);
  const podeIniciarLocal = Boolean(ponte?.iniciarServidorLocal);

  const tentar = () => {
    setErro(null);
    reconectarAgora();
  };

  const salvar = async (event: FormEvent) => {
    event.preventDefault();
    if (!ponte) return;
    const destino = endereco.trim();
    if (!destino) return;
    const resposta = await ponte.definirServidor(destino);
    if (resposta.error)
      setErro(t("connection.serverError", { motivo: resposta.error }));
  };

  const iniciarLocal = async () => {
    if (!ponte?.iniciarServidorLocal) return;
    setIniciando(true);
    setErro(null);
    try {
      const resposta = await ponte.iniciarServidorLocal();
      if (resposta.error)
        setErro(t("connection.localError", { motivo: resposta.error }));
    } catch (failure) {
      setErro(
        t("connection.localError", {
          motivo: failure instanceof Error ? failure.message : String(failure),
        }),
      );
    } finally {
      setIniciando(false);
    }
  };

  return (
    <div
      className="modal-backdrop connection-lost"
      data-testid="aviso-de-servidor-fora"
    >
      <section
        className="modal connection-lost__panel"
        role="alertdialog"
        aria-modal="true"
        aria-label={t("connection.ariaLabel")}
      >
        <span className="eyebrow">{t("connection.eyebrow")}</span>
        <h2>{t("connection.offlineTitle")}</h2>
        <p className="modal-hint" data-testid="motivo-da-queda">
          {t("connection.offlineDescription", { endereco: exibido })}
        </p>
        <p className="connection-lost__status" data-testid="situacao-da-conexao">
          {t("connection.trying")}
        </p>

        {erro && (
          <p className="connection-lost__error" role="alert">
            {erro}
          </p>
        )}

        <div className="auth-actions">
          <button
            type="button"
            className="primary-button"
            data-testid="reconectar-agora"
            onClick={tentar}
            autoFocus
          >
            {t("connection.retry")}
          </button>
          {ponte && !embutido && podeIniciarLocal && (
            <button
              type="button"
              className="secondary-button"
              data-testid="iniciar-servidor-local"
              onClick={() => void iniciarLocal()}
              disabled={iniciando}
            >
              {iniciando
                ? t("connection.localStarting")
                : t("connection.useThisMachine")}
            </button>
          )}
        </div>

        {ponte && !embutido && (
          <p className="modal-hint connection-lost__hint">
            {t("connection.localHint")}
          </p>
        )}

        {!ponte && nativoAndroid && (
          <div className="connection-lost__change">
            <button
              type="button"
              className="link-button"
              data-testid="trocar-servidor"
              onClick={() => {
                esquecerServidor();
                window.location.reload();
              }}
            >
              {t("connection.changeServer")}
            </button>
          </div>
        )}

        {ponte ? (
          <div className="connection-lost__change">
            <button
              type="button"
              className="link-button"
              data-testid="abrir-troca-de-servidor"
              aria-expanded={trocando}
              onClick={() => setTrocando((aberto) => !aberto)}
            >
              {t("connection.changeServer")}
            </button>
            {trocando && (
              <form onSubmit={(event) => void salvar(event)}>
                <label htmlFor="connectionServer">
                  {t("connection.serverAddress")}
                </label>
                <input
                  id="connectionServer"
                  type="url"
                  autoComplete="off"
                  placeholder={t("connection.serverPlaceholder")}
                  value={endereco}
                  data-testid="endereco-do-servidor"
                  onChange={(event) => setEndereco(event.target.value)}
                />
                <button
                  type="submit"
                  className="primary-button"
                  data-testid="salvar-servidor"
                  disabled={!endereco.trim()}
                >
                  {t("connection.saveServer")}
                </button>
              </form>
            )}
          </div>
        ) : !nativoAndroid ? (
          <p className="modal-hint connection-lost__hint">
            {t("connection.browserHint")}
          </p>
        ) : null}
      </section>
    </div>
  );
}
