import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { obterPonte } from "@/lib/desktop/ponte";

type Dica =
  | { tipo: "embutido" | "conectado"; endereco: string }
  | { tipo: "salvo" }
  | { tipo: "erro"; texto: string };

const CHAVES = {
  embutido: "serverSettings.embedded",
  conectado: "serverSettings.connected",
  salvo: "serverSettings.saved",
} as const;

/**
 * It only appears on the desktop: in the browser the server is the origin itself.
 */
export function ConfiguracaoDoServidor() {
  const { t } = useTranslation();
  const ponte = obterPonte();
  const [endereco, setEndereco] = useState("");
  const [dica, setDica] = useState<Dica | null>(null);

  useEffect(() => {
    if (!ponte) return;
    void ponte.servidor().then((dados) => {
      setEndereco(dados.configurado ?? "");
      setDica(
        dados.embutido
          ? { tipo: "embutido", endereco: dados.emUso }
          : { tipo: "conectado", endereco: dados.emUso },
      );
    });
  }, [ponte]);

  if (!ponte) return null;

  const salvar = async (valor: string | null) => {
    const resposta = await ponte.definirServidor(valor);
    if (resposta.error) setDica({ tipo: "erro", texto: resposta.error });
    else setDica({ tipo: "salvo" });
  };

  const textoDaDica = dica
    ? dica.tipo === "erro"
      ? dica.texto
      : t(CHAVES[dica.tipo], "endereco" in dica ? { endereco: dica.endereco } : {})
    : "";

  return (
    <div className="server-settings" data-testid="config-servidor">
      <h3>{t("serverSettings.title")}</h3>
      <label htmlFor="serverInput">{t("serverSettings.address")}</label>
      <input
        id="serverInput"
        type="url"
        autoComplete="off"
        placeholder={t("serverSettings.placeholder")}
        value={endereco}
        data-testid="entrada-servidor"
        onChange={(evento) => setEndereco(evento.target.value)}
      />
      <div className="auth-actions">
        <button
          className="secondary-button"
          type="button"
          data-testid="servidor-local"
          onClick={() => void salvar(null)}
        >
          {t("serverSettings.useThisMachine")}
        </button>
        <button
          className="primary-button"
          type="button"
          data-testid="servidor-salvar"
          onClick={() => void salvar(endereco.trim() || null)}
        >
          {t("serverSettings.saveAndRestart")}
        </button>
      </div>
      <p className="modal-hint">{textoDaDica}</p>
    </div>
  );
}
