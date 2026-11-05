import "./ServerSetup.css";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  normalizarUrlDoServidor,
  salvarServidor,
  servidorPadrao,
  verificarServidorVertice,
} from "@/lib/server-url";

/**
 * First screen of the Android app: where is the server?
 *
 * The address is kept in the WebView's localStorage; app reloads against it
 * while continuing to load the bundled client, so the native plugins stay
 * available.
 */
export function ServerSetup({ aoConectar }: { aoConectar?: () => void }) {
  const { t } = useTranslation();
  const [endereco, setEndereco] = useState(() => servidorPadrao());
  const [verificando, setVerificando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const conectar = async (event: FormEvent) => {
    event.preventDefault();
    const normalizado = normalizarUrlDoServidor(endereco);
    if (!normalizado) {
      setErro(t("serverSetup.invalid"));
      return;
    }
    setVerificando(true);
    setErro(null);
    const resultado = await verificarServidorVertice(normalizado);
    if (resultado !== "ok") {
      setVerificando(false);
      setErro(
        t(
          resultado === "tempo"
            ? "serverSetup.timeout"
            : "serverSetup.notVertice",
        ),
      );
      return;
    }
    salvarServidor(normalizado);
    (aoConectar ?? (() => location.reload()))();
  };

  return (
    <main className="server-setup" data-testid="configuracao-do-servidor">
      <section className="server-setup__card">
        <div className="server-setup__brand">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <strong className="brand-name">Vértice</strong>
        </div>
        <span className="eyebrow">{t("serverSetup.eyebrow")}</span>
        <h1>{t("serverSetup.title")}</h1>
        <p>{t("serverSetup.description")}</p>

        <form onSubmit={(event) => void conectar(event)}>
          <label htmlFor="serverSetupAddress">
            {t("serverSetup.address")}
          </label>
          <input
            id="serverSetupAddress"
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder={t("serverSetup.placeholder")}
            value={endereco}
            autoFocus
            data-testid="servidor-inicial"
            aria-invalid={Boolean(erro)}
            aria-describedby={erro ? "serverSetupError" : undefined}
            onChange={(event) => setEndereco(event.target.value)}
          />
          {erro && (
            <p
              id="serverSetupError"
              className="server-setup__error"
              role="alert"
              data-testid="erro-do-servidor"
            >
              {erro}
            </p>
          )}
          <button
            type="submit"
            className="primary-button"
            disabled={verificando || !endereco.trim()}
            data-testid="conectar-ao-servidor"
          >
            {verificando
              ? t("serverSetup.checking")
              : t("serverSetup.connect")}
          </button>
        </form>
        <p className="server-setup__hint">{t("serverSetup.hint")}</p>
      </section>
    </main>
  );
}
