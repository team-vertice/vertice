import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  getVpnBridge,
  type VpnApp,
} from "@/lib/desktop/bridge";
import { Icone } from "@/components/Icon";
import { useVpn } from "@/stores/vpn";
import {
  adicionarPortasDoApp,
  agruparApps,
  appCoberto,
  faixasDePortas,
  parseFirewall,
  removerPortasDoApp,
  serializeFirewall,
  type FirewallMode,
  type FirewallRuleRow,
  type GrupoDeApps,
} from "./firewall";
import { LocalVpnSection } from "./LocalVpnSection";
import "./VpnSettings.css";

const MODOS: FirewallMode[] = ["all", "games", "block", "custom"];
const REGRA_VAZIA: FirewallRuleRow = {
  protocol: "both",
  start: "",
  end: "",
};

/**
 * Global VPN firewall, inside the settings modal. One policy for every room on
 * this computer (the Nuuvia GUI's global policy), never per room: the room
 * screen only turns the tunnel on or off.
 */
export function ConfiguracaoDaVpn() {
  const { t } = useTranslation();
  const firewall = useVpn((state) => state.firewall);
  const definirFirewall = useVpn((state) => state.definirFirewall);
  const inicial = useMemo(() => parseFirewall(firewall), [firewall]);
  const [modo, setModo] = useState<FirewallMode>(inicial.mode);
  const [regras, setRegras] = useState<FirewallRuleRow[]>(inicial.rules);
  const [icmp, setIcmp] = useState(inicial.icmp);
  const [aplicado, setAplicado] = useState(false);
  // Canonical string produced by this editor. Without it, the store update
  // would reparse the profile and split a "TCP+UDP" row into two rows.
  const [aplicadoComo, setAplicadoComo] = useState<string | null>(null);
  // Listening apps modal (custom mode only).
  const [appsAbertos, setAppsAbertos] = useState(false);
  const [apps, setApps] = useState<VpnApp[]>([]);
  const [appsCarregando, setAppsCarregando] = useState(false);
  const [appsErro, setAppsErro] = useState<string | null>(null);
  const [filtroDeApps, setFiltroDeApps] = useState("");

  // Another screen (or a reconnect) changed the saved policy: follow it.
  useEffect(() => {
    if (firewall === aplicadoComo) return;
    const proximo = parseFirewall(firewall);
    setModo(proximo.mode);
    setRegras(proximo.rules);
    setIcmp(proximo.icmp);
  }, [firewall, aplicadoComo]);

  useEffect(() => {
    if (modo !== "custom") setAppsAbertos(false);
  }, [modo]);

  useEffect(() => {
    if (!appsAbertos) return;
    // The dialog covers the settings screen; lock its scroll containers so no
    // second scrollbar stays visible behind the translucent backdrop.
    document.body.classList.add("vpn-apps-aberto");
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setAppsAbertos(false);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => {
      document.body.classList.remove("vpn-apps-aberto");
      window.removeEventListener("keydown", aoTeclar);
    };
  }, [appsAbertos]);

  const candidato = serializeFirewall(modo, regras, icmp);
  const valido = candidato !== null;

  const aplicar = () => {
    if (!candidato) return;
    setAplicadoComo(candidato);
    definirFirewall(candidato);
    setAplicado(true);
    window.setTimeout(() => setAplicado(false), 1600);
  };

  const mudarModo = (proximo: FirewallMode) => {
    setModo(proximo);
    setAplicado(false);
  };

  const mudarRegra = (indice: number, mudanca: Partial<FirewallRuleRow>) => {
    setRegras((atuais) =>
      atuais.map((regra, posicao) =>
        posicao === indice ? { ...regra, ...mudanca } : regra,
      ),
    );
    setAplicado(false);
  };

  const carregarApps = async () => {
    const bridge = getVpnBridge();
    if (!bridge?.listApps) {
      setAppsErro(t("vpn.settings.appsError"));
      return;
    }
    setAppsCarregando(true);
    setAppsErro(null);
    try {
      const resposta = await bridge.listApps();
      if (resposta?.ok === false)
        throw new Error(resposta.error || "listApps");
      setApps(resposta?.apps ?? []);
    } catch {
      setAppsErro(t("vpn.settings.appsError"));
    } finally {
      setAppsCarregando(false);
    }
  };

  const abrirApps = () => {
    setAppsAbertos(true);
    setFiltroDeApps("");
    void carregarApps();
  };

  const alternarApp = (app: GrupoDeApps) => {
    setRegras((atuais) =>
      appCoberto(atuais, app)
        ? removerPortasDoApp(atuais, app)
        : adicionarPortasDoApp(atuais, app),
    );
    setAplicado(false);
  };

  const grupos = useMemo(() => agruparApps(apps), [apps]);
  const termo = filtroDeApps.trim().toLowerCase();
  const appsVisiveis = grupos.filter(
    (grupo) => !termo || grupo.process.toLowerCase().includes(termo),
  );

  if (!getVpnBridge())
    return (
      <div className="vpn-desktop-only" data-testid="vpn-desktop-only">
        <span className="vpn-desktop-only__icone" aria-hidden="true">
          <Icone nome="tela" tamanho={20} />
        </span>
        <p>{t("vpn.desktopOnly")}</p>
      </div>
    );

  return (
    <div className="vpn-config" data-testid="configuracao-da-vpn">
      <LocalVpnSection />
      <h3 className="config-titulo">{t("vpn.settings.title")}</h3>
      <p className="modal-hint">{t("vpn.settings.hint")}</p>

      <div
        className="vpn-config__modos"
        role="group"
        aria-label={t("vpn.settings.title")}
      >
        {MODOS.map((item) => (
          <button
            key={item}
            type="button"
            className={`vpn-config__modo${modo === item ? " is-ativo" : ""}`}
            data-testid={`vpn-modo-${item}`}
            aria-pressed={modo === item}
            onClick={() => mudarModo(item)}
          >
            {t(`vpn.settings.mode.${item}`)}
          </button>
        ))}
      </div>

      <p className="vpn-config__descricao">
        {t(`vpn.settings.desc.${modo}`)}
      </p>
      {(modo === "games" || modo === "block") && (
        <p className="vpn-config__aviso">{t("vpn.settings.warning")}</p>
      )}

      {modo === "custom" && (
        <div className="vpn-config__regras">
          <div className="vpn-config__cabecalho">
            <span>{t("vpn.settings.ports")}</span>
            <div className="vpn-config__acoes">
              <button
                type="button"
                className="vpn-config__apps-botao"
                data-testid="vpn-apps"
                title={t("vpn.settings.appsHint")}
                onClick={abrirApps}
              >
                {t("vpn.settings.apps")}
              </button>
              <button
                type="button"
                className="vpn-config__adicionar"
                data-testid="vpn-adicionar-regra"
                title={t("vpn.settings.add")}
                aria-label={t("vpn.settings.add")}
                onClick={() => {
                  setRegras((atuais) => [{ ...REGRA_VAZIA }, ...atuais]);
                  setAplicado(false);
                }}
              >
                +
              </button>
            </div>
          </div>

          {regras.length === 0 && (
            <p className="modal-hint">{t("vpn.settings.noRules")}</p>
          )}

          {regras.map((regra, indice) => (
            <div className="vpn-config__linha" key={indice}>
              <select
                value={regra.protocol}
                data-testid={`vpn-regra-${indice}-protocolo`}
                aria-label={t("vpn.settings.protocol")}
                onChange={(evento) =>
                  mudarRegra(indice, {
                    protocol: evento.target.value as FirewallRuleRow["protocol"],
                  })
                }
              >
                <option value="both">{t("vpn.settings.both")}</option>
                <option value="tcp">TCP</option>
                <option value="udp">UDP</option>
              </select>
              <input
                inputMode="numeric"
                placeholder={t("vpn.settings.port")}
                data-testid={`vpn-regra-${indice}-inicio`}
                aria-label={t("vpn.settings.port")}
                value={regra.start}
                onChange={(evento) =>
                  mudarRegra(indice, { start: evento.target.value })
                }
              />
              <span aria-hidden="true">–</span>
              <input
                inputMode="numeric"
                placeholder={t("vpn.settings.end")}
                data-testid={`vpn-regra-${indice}-fim`}
                aria-label={t("vpn.settings.end")}
                value={regra.end}
                onChange={(evento) =>
                  mudarRegra(indice, { end: evento.target.value })
                }
              />
              <button
                type="button"
                className="vpn-config__remover"
                data-testid={`vpn-regra-${indice}-remover`}
                title={t("vpn.settings.remove")}
                aria-label={t("vpn.settings.remove")}
                onClick={() => {
                  setRegras((atuais) =>
                    atuais.filter((_, posicao) => posicao !== indice),
                  );
                  setAplicado(false);
                }}
              >
                ×
              </button>
            </div>
          ))}

          <label className="hotkey-row option-row">
            <span className="hotkey-label">{t("vpn.settings.icmp")}</span>
            <input
              type="checkbox"
              checked={icmp}
              data-testid="vpn-icmp"
              onChange={(evento) => {
                setIcmp(evento.target.checked);
                setAplicado(false);
              }}
            />
          </label>
        </div>
      )}

      {!valido && (
        <p className="vpn-config__erro" role="alert">
          {t("vpn.settings.invalid")}
        </p>
      )}

      <button
        type="button"
        className="vpn-config__aplicar"
        data-testid="vpn-aplicar"
        disabled={!valido}
        onClick={aplicar}
      >
        {aplicado ? t("vpn.settings.applied") : t("vpn.settings.apply")}
      </button>

      {appsAbertos &&
        createPortal(
        <div
          className="vpn-apps"
          role="dialog"
          aria-modal="true"
          aria-label={t("vpn.settings.appsTitle")}
          data-testid="vpn-apps-modal"
          onClick={(evento) => {
            if (evento.target === evento.currentTarget) setAppsAbertos(false);
          }}
        >
          <div className="vpn-apps__cartao">
            <div className="vpn-apps__cabecalho">
              <div className="vpn-apps__titulo-bloco">
                <span className="vpn-apps__eyebrow">{t("config.vpn")}</span>
                <strong>{t("vpn.settings.appsTitle")}</strong>
              </div>
              <button
                type="button"
                className="vpn-apps__fechar-icone"
                aria-label={t("vpn.settings.appsClose")}
                onClick={() => setAppsAbertos(false)}
              >
                ×
              </button>
            </div>
            <p className="modal-hint">{t("vpn.settings.appsHint")}</p>

            <div className="vpn-apps__ferramentas">
              <input
                className="vpn-apps__busca"
                type="search"
                placeholder={t("vpn.settings.appsFilter")}
                aria-label={t("vpn.settings.appsFilter")}
                data-testid="vpn-apps-filtro"
                value={filtroDeApps}
                onChange={(evento) => setFiltroDeApps(evento.target.value)}
              />
              <button
                type="button"
                className="vpn-apps__atualizar"
                data-testid="vpn-apps-atualizar"
                disabled={appsCarregando}
                onClick={() => void carregarApps()}
              >
                {t("vpn.settings.appsRefresh")}
              </button>
            </div>

            {appsCarregando && (
              <p className="vpn-apps__estado">
                {t("vpn.settings.appsLoading")}
              </p>
            )}
            {!appsCarregando && appsErro && (
              <p className="vpn-apps__estado vpn-config__erro">{appsErro}</p>
            )}
            {!appsCarregando && !appsErro && appsVisiveis.length === 0 && (
              <p className="vpn-apps__estado">
                {t("vpn.settings.appsEmpty")}
              </p>
            )}

            {!appsCarregando && appsVisiveis.length > 0 && (
              <ul className="vpn-apps__lista">
                {appsVisiveis.map((grupo, indice) => {
                  const tcp = faixasDePortas(grupo.ports, "tcp");
                  const udp = faixasDePortas(grupo.ports, "udp");
                  const chips = [
                    ...tcp.slice(0, 4).map((faixa) => `TCP ${faixa}`),
                    ...udp.slice(0, 4).map((faixa) => `UDP ${faixa}`),
                  ];
                  const restantes = tcp.length + udp.length - chips.length;
                  const detalhe = [
                    tcp.length ? `TCP ${tcp.join(", ")}` : "",
                    udp.length ? `UDP ${udp.join(", ")}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  const coberto = appCoberto(regras, grupo);
                  return (
                    <li className="vpn-apps__item" key={grupo.process}>
                      <div className="vpn-apps__info">
                        <div className="vpn-apps__nome">
                          <strong>{grupo.process}</strong>
                          <small>
                            {t("vpn.settings.appsPids")}{" "}
                            {grupo.pids.join(", ")}
                          </small>
                        </div>
                        <div className="vpn-apps__portas" title={detalhe}>
                          {chips.map((chip) => (
                            <span className="vpn-apps__porta" key={chip}>
                              {chip}
                            </span>
                          ))}
                          {restantes > 0 && (
                            <span className="vpn-apps__porta vpn-apps__porta--mais">
                              +{restantes}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={
                          coberto
                            ? "vpn-apps__remover"
                            : "vpn-apps__adicionar"
                        }
                        data-testid={`vpn-app-${indice}`}
                        onClick={() => alternarApp(grupo)}
                      >
                        {coberto
                          ? t("vpn.settings.appRemove")
                          : t("vpn.settings.appAdd")}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
