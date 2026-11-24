import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getDesktopBridge, getVpnBridge } from "@/lib/desktop/bridge";
import { useCall } from "@/stores/call";
import { useLocalVpn } from "@/stores/localVpn";
import "./LocalVpnSection.css";

function Titulo() {
  const { t } = useTranslation();
  return (
    <h3 className="config-titulo">
      {`${t("vpn.local.title")} (`}
      <span className="vpn-local__marca">{t("vpn.local.brand")}</span>
      {")"}
    </h3>
  );
}

function portaDoEndereco(nome: string | null) {
  const achado = /-(\d{1,5})\.nuuvia\.vpn$/i.exec(nome ?? "");
  return achado ? Number(achado[1]) : 8080;
}

function senhaAleatoria() {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/[+/=]/g, "")
    .slice(0, 12);
}

async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

export function LocalVpnSection() {
  const { t } = useTranslation();
  const modo = useCall((state) => state.modo);
  const local = useLocalVpn();
  const [endereco, setEndereco] = useState(local.roomName ?? "");
  const [senha, setSenha] = useState(local.password ?? "");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const [entrada, setEntrada] = useState("");
  const [senhaDeEntrada, setSenhaDeEntrada] = useState("");
  const [servidorLocal, setServidorLocal] = useState(false);

  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop?.servidor) {
      setServidorLocal(false);
      return;
    }
    let vivo = true;
    void desktop
      .servidor()
      .then((dados) => {
        if (vivo) setServidorLocal(Boolean(dados.embutido));
      })
      .catch(() => {
        if (vivo) setServidorLocal(false);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const ponte = getVpnBridge();
  const disponivel =
    modo === "local" &&
    servidorLocal &&
    Boolean(ponte?.status) &&
    Boolean(getDesktopBridge()?.servidor);

  useEffect(() => {
    if (!disponivel || local.mode !== "off") return;
    let vivo = true;
    setGerando(true);
    local
      .prepararHost()
      .then(({ roomName }) => {
        if (vivo) {
          setEndereco(roomName);
          setErro(null);
        }
      })
      .catch((error: unknown) => {
        if (vivo) setErro(String((error as Error)?.message ?? error));
      })
      .finally(() => {
        if (vivo) setGerando(false);
      });
    return () => {
      vivo = false;
    };
    // `local.prepararHost` is a stable store action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disponivel, local.mode]);

  if (!disponivel) return null;

  const copiarTexto = async (texto: string, chave: string) => {
    if (await copiar(texto)) {
      setCopiado(chave);
      window.setTimeout(() => setCopiado(null), 1600);
    }
  };

  const criar = async () => {
    setErro(null);
    const ok = await local.criarHost(endereco.trim(), senha);
    if (!ok) setErro(useLocalVpn.getState().error);
  };

  const entrar = async () => {
    setErro(null);
    const ok = await local.entrar(entrada.trim(), senhaDeEntrada);
    if (!ok) setErro(useLocalVpn.getState().error);
  };

  if (local.mode === "host" || (local.mode === "join" && local.phase !== "off")) {
    const souHost = local.mode === "host";
    return (
      <section className="vpn-local" data-testid="vpn-local-ativa">
        <Titulo />
        <p className="modal-hint">
          {souHost ? t("vpn.local.hostActiveHint") : t("vpn.local.joinActiveHint")}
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
                onClick={() => void copiarTexto(local.roomName ?? "", "sala")}
              >
                {copiado === "sala" ? t("vpn.local.copied") : t("vpn.local.copy")}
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
                  onClick={() => void copiarTexto(local.password, "senha")}
                >
                  {copiado === "senha" ? t("vpn.local.copied") : t("vpn.local.copy")}
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt>{souHost ? t("vpn.local.ownIp") : t("vpn.local.hostIp")}</dt>
            <dd>
              <code>{souHost ? local.ownIp ?? "…" : local.hostIp ?? "…"}</code>
            </dd>
          </div>
          <div>
            <dt>{t("vpn.local.server")}</dt>
            <dd>
              <code>
                {local.serverUrl ??
                  (souHost && local.ownIp
                    ? `http://${local.ownIp}:${portaDoEndereco(local.roomName)}`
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
            {souHost ? t("vpn.local.stop") : t("vpn.local.disconnect")}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="vpn-local" data-testid="vpn-local">
      <Titulo />
      <p className="modal-hint">{t("vpn.local.hint")}</p>
      <p style={{ color: "var(--erro)", minHeight: 18 }}>{erro ?? local.error ?? ""}</p>

      <div className="vpn-local__bloco">
        <h4>{t("vpn.local.hostTitle")}</h4>
        <label className="vpn-local__campo">
          <span>{t("vpn.local.address")}</span>
          <input
            value={endereco}
            readOnly
            data-testid="vpn-local-endereco"
            placeholder={gerando ? t("vpn.local.generating") : ""}
          />
          <button
            type="button"
            className="vpn-local__copiar"
            disabled={!endereco}
            onClick={() => void copiarTexto(endereco, "host")}
          >
            {copiado === "host" ? t("vpn.local.copied") : t("vpn.local.copy")}
          </button>
        </label>
        <label className="vpn-local__campo">
          <span>{t("vpn.local.password")}</span>
          <input
            type={mostrarSenha ? "text" : "password"}
            value={senha}
            autoComplete="new-password"
            data-testid="vpn-local-senha"
            onChange={(evento) => setSenha(evento.target.value)}
            placeholder={t("vpn.local.passwordOptional")}
          />
          <button
            type="button"
            className="vpn-local__copiar"
            onClick={() => setMostrarSenha((atual) => !atual)}
          >
            {mostrarSenha ? t("vpn.local.hide") : t("vpn.local.show")}
          </button>
          <button
            type="button"
            className="vpn-local__copiar"
            onClick={() => setSenha(senhaAleatoria())}
          >
            {t("vpn.local.generatePassword")}
          </button>
        </label>
        <p className="vpn-local__dica">
          {senha ? t("vpn.local.passwordSet") : t("vpn.local.noPasswordHint")}
        </p>
        <button
          type="button"
          className="vpn-local__acao primario"
          disabled={!endereco || local.phase === "connecting"}
          data-testid="vpn-local-criar"
          onClick={() => void criar()}
        >
          {t("vpn.local.host")}
        </button>
      </div>

      <div className="vpn-local__bloco">
        <h4>{t("vpn.local.joinTitle")}</h4>
        <label className="vpn-local__campo">
          <span>{t("vpn.local.address")}</span>
          <input
            value={entrada}
            data-testid="vpn-local-entrada"
            placeholder={t("vpn.local.addressPlaceholder")}
            onChange={(evento) => setEntrada(evento.target.value)}
          />
        </label>
        <label className="vpn-local__campo">
          <span>{t("vpn.local.password")}</span>
          <input
            type="password"
            value={senhaDeEntrada}
            autoComplete="off"
            data-testid="vpn-local-senha-entrada"
            placeholder={t("vpn.local.passwordOptional")}
            onChange={(evento) => setSenhaDeEntrada(evento.target.value)}
          />
        </label>
        <button
          type="button"
          className="vpn-local__acao primario"
          disabled={!entrada || local.phase === "connecting"}
          data-testid="vpn-local-entrar"
          onClick={() => void entrar()}
        >
          {local.phase === "connecting" && local.mode === "join"
            ? t("vpn.local.connecting")
            : t("vpn.local.join")}
        </button>
      </div>
    </section>
  );
}
