import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getDesktopBridge, getVpnBridge } from "@/lib/desktop/bridge";
import { useCall } from "@/stores/call";
import { useLocalVpn } from "@/stores/localVpn";
import "./LocalVpnSection.css";

function Title() {
  const { t } = useTranslation();
  return (
    <h3 className="config-titulo">
      {`${t("vpn.local.title")} (`}
      <span className="vpn-local__marca">{t("vpn.local.brand")}</span>
      {")"}
    </h3>
  );
}

function portFromAddress(name: string | null) {
  const found = /-(\d{1,5})\.nuuvia\.vpn$/i.exec(name ?? "");
  return found ? Number(found[1]) : 8080;
}

function randomPassword() {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/[+/=]/g, "")
    .slice(0, 12);
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function LocalVpnSection() {
  const { t } = useTranslation();
  const mode = useCall((state) => state.mode);
  const local = useLocalVpn();
  const [address, setAddress] = useState(local.roomName ?? "");
  const [password, setPassword] = useState(local.password ?? "");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [joinAddress, setJoinAddress] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [localServer, setLocalServer] = useState(false);

  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop?.servidor) {
      setLocalServer(false);
      return;
    }
    let alive = true;
    void desktop
      .servidor()
      .then((data) => {
        if (alive) setLocalServer(Boolean(data.embutido));
      })
      .catch(() => {
        if (alive) setLocalServer(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const bridge = getVpnBridge();
  const available =
    mode === "local" &&
    localServer &&
    Boolean(bridge?.status) &&
    Boolean(getDesktopBridge()?.servidor);

  useEffect(() => {
    if (!available || local.mode !== "off") return;
    let alive = true;
    setGenerating(true);
    local
      .prepararHost()
      .then(({ roomName }) => {
        if (alive) {
          setAddress(roomName);
          setError(null);
        }
      })
      .catch((error: unknown) => {
        if (alive) setError(String((error as Error)?.message ?? error));
      })
      .finally(() => {
        if (alive) setGenerating(false);
      });
    return () => {
      alive = false;
    };
    // `local.prepararHost` is a stable store action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available, local.mode]);

  if (!available) return null;

  const copyValue = async (text: string, key: string) => {
    if (await copyText(text)) {
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1600);
    }
  };

  const createHost = async () => {
    setError(null);
    const success = await local.criarHost(address.trim(), password);
    if (!success) setError(useLocalVpn.getState().error);
  };

  const join = async () => {
    setError(null);
    const success = await local.entrar(joinAddress.trim(), joinPassword);
    if (!success) setError(useLocalVpn.getState().error);
  };

  if (local.mode === "host" || (local.mode === "join" && local.phase !== "off")) {
    const isHost = local.mode === "host";
    return (
      <section className="vpn-local" data-testid="vpn-local-ativa">
        <Title />
        <p className="modal-hint">
          {isHost ? t("vpn.local.hostActiveHint") : t("vpn.local.joinActiveHint")}
        </p>
        <p style={{ color: "var(--erro)", minHeight: 18 }}>{local.error ?? ""}</p>
        <dl className="vpn-local__dados">
          <div>
            <dt>{t("vpn.local.address")}</dt>
            <dd>
              <code>{local.roomName}</code>
              <button
                type="button"
                className="vpn-local__copiar"
                onClick={() => void copyValue(local.roomName ?? "", "sala")}
              >
                {copied === "sala" ? t("vpn.local.copied") : t("vpn.local.copy")}
              </button>
            </dd>
          </div>
          <div>
            <dt>{t("vpn.local.password")}</dt>
            <dd>
              <code>{local.password ? "••••••••" : t("vpn.local.noPassword")}</code>
              {local.password && (
                <button
                  type="button"
                  className="vpn-local__copiar"
                  onClick={() => void copyValue(local.password, "senha")}
                >
                  {copied === "senha" ? t("vpn.local.copied") : t("vpn.local.copy")}
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt>{isHost ? t("vpn.local.ownIp") : t("vpn.local.hostIp")}</dt>
            <dd>
              <code>{isHost ? local.ownIp ?? "…" : local.hostIp ?? "…"}</code>
            </dd>
          </div>
          <div>
            <dt>{t("vpn.local.server")}</dt>
            <dd>
              <code>
                {local.serverUrl ??
                  (isHost && local.ownIp
                    ? `http://${local.ownIp}:${portFromAddress(local.roomName)}`
                    : "…")}
              </code>
            </dd>
          </div>
          <div>
            <dt>{t("vpn.local.peers")}</dt>
            <dd>{local.peers}</dd>
          </div>
        </dl>
        <div className="vpn-local__acoes">
          <button
            type="button"
            className="vpn-local__acao perigo"
            onClick={() => void local.desconectar()}
          >
            {isHost ? t("vpn.local.stop") : t("vpn.local.disconnect")}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="vpn-local" data-testid="vpn-local">
      <Title />
      <p className="modal-hint">{t("vpn.local.hint")}</p>
      <p style={{ color: "var(--erro)", minHeight: 18 }}>{error ?? local.error ?? ""}</p>

      <div className="vpn-local__bloco">
        <h4>{t("vpn.local.hostTitle")}</h4>
        <label className="vpn-local__campo">
          <span>{t("vpn.local.address")}</span>
          <input
            value={address}
            readOnly
            data-testid="vpn-local-endereco"
            placeholder={generating ? t("vpn.local.generating") : ""}
          />
          <button
            type="button"
            className="vpn-local__copiar"
            disabled={!address}
            onClick={() => void copyValue(address, "host")}
          >
            {copied === "host" ? t("vpn.local.copied") : t("vpn.local.copy")}
          </button>
        </label>
        <label className="vpn-local__campo">
          <span>{t("vpn.local.password")}</span>
          <input
            type={showPassword ? "text" : "password"}
            value={password}
            autoComplete="new-password"
            data-testid="vpn-local-senha"
            onChange={(event) => setPassword(event.target.value)}
            placeholder={t("vpn.local.passwordOptional")}
          />
          <button
            type="button"
            className="vpn-local__copiar"
            onClick={() => setShowPassword((current) => !current)}
          >
            {showPassword ? t("vpn.local.hide") : t("vpn.local.show")}
          </button>
          <button
            type="button"
            className="vpn-local__copiar"
            onClick={() => setPassword(randomPassword())}
          >
            {t("vpn.local.generatePassword")}
          </button>
        </label>
        <p className="vpn-local__dica">
          {password ? t("vpn.local.passwordSet") : t("vpn.local.noPasswordHint")}
        </p>
        <button
          type="button"
          className="vpn-local__acao primario"
          disabled={!address || local.phase === "connecting"}
          data-testid="vpn-local-criar"
          onClick={() => void createHost()}
        >
          {t("vpn.local.host")}
        </button>
      </div>

      <div className="vpn-local__bloco">
        <h4>{t("vpn.local.joinTitle")}</h4>
        <label className="vpn-local__campo">
          <span>{t("vpn.local.address")}</span>
          <input
            value={joinAddress}
            data-testid="vpn-local-entrada"
            placeholder={t("vpn.local.addressPlaceholder")}
            onChange={(event) => setJoinAddress(event.target.value)}
          />
        </label>
        <label className="vpn-local__campo">
          <span>{t("vpn.local.password")}</span>
          <input
            type="password"
            value={joinPassword}
            autoComplete="off"
            data-testid="vpn-local-senha-entrada"
            placeholder={t("vpn.local.passwordOptional")}
            onChange={(event) => setJoinPassword(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="vpn-local__acao primario"
          disabled={!joinAddress || local.phase === "connecting"}
          data-testid="vpn-local-entrar"
          onClick={() => void join()}
        >
          {local.phase === "connecting" && local.mode === "join"
            ? t("vpn.local.connecting")
            : t("vpn.local.join")}
        </button>
      </div>
    </section>
  );
}
