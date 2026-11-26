import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getDesktopBridge } from "@/lib/desktop/bridge";

type Hint =
  | { type: "embedded" | "connected"; address: string }
  | { type: "saved" }
  | { type: "error"; text: string };

const KEYS = {
  embedded: "serverSettings.embedded",
  connected: "serverSettings.connected",
  saved: "serverSettings.saved",
} as const;

/**
 * It only appears on the desktop: in the browser the server is the origin itself.
 */
export function ServerSettings() {
  const { t } = useTranslation();
  const bridge = getDesktopBridge();
  const [address, setAddress] = useState("");
  const [hint, setHint] = useState<Hint | null>(null);

  useEffect(() => {
    if (!bridge) return;
    void bridge.servidor().then((data) => {
      setAddress(data.configurado ?? "");
      setHint(
        data.embutido
          ? { type: "embedded", address: data.emUso }
          : { type: "connected", address: data.emUso },
      );
    });
  }, [bridge]);

  if (!bridge) return null;

  const save = async (value: string | null) => {
    const response = await bridge.definirServidor(value);
    if (response.error) setHint({ type: "error", text: response.error });
    else setHint({ type: "saved" });
  };

  const hintText = hint
    ? hint.type === "error"
      ? hint.text
      : t(KEYS[hint.type], "address" in hint ? { endereco: hint.address } : {})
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
        value={address}
        data-testid="entrada-servidor"
        onChange={(event) => setAddress(event.target.value)}
      />
      <div className="auth-actions">
        <button
          className="secondary-button"
          type="button"
          data-testid="servidor-local"
          onClick={() => void save(null)}
        >
          {t("serverSettings.useThisMachine")}
        </button>
        <button
          className="primary-button"
          type="button"
          data-testid="servidor-salvar"
          onClick={() => void save(address.trim() || null)}
        >
          {t("serverSettings.saveAndRestart")}
        </button>
      </div>
      <p className="modal-hint">{hintText}</p>
    </div>
  );
}
