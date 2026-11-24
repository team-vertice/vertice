import "./LoginModal.css";
import "@/components/Modal.css";
import "@/styles/actions.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { STORAGE } from "@/config";
import { ConfiguracaoDeAtalhos } from "@/features/shortcuts/ShortcutSettings";
import { ConfiguracaoDeNotificacoes } from "@/features/notifications/NotificationSettings";
import { ConfiguracaoDeAtualizacoes } from "@/features/updates/UpdateSettings";
import { SeletorDeIdioma } from "@/features/language/LanguageSelector";
import { EtiquetaDeCargo } from "@/features/roles/RoleBadge";
import { UserAvatar } from "@/components/UserAvatar";
import {
  setDisplayName,
  trocarUsuario,
  uploadAvatar,
} from "@/lib/identity/client";
import { forgetName, nomeLembrado } from "@/lib/identity/rememberedName";
import {
  entrarComConta,
  entrarComoVisitante,
  sairDaConta,
} from "@/lib/runtime";
import { useCall } from "@/stores/call";
import { useIdentity } from "@/stores/identity";
import { useLocalVpn } from "@/stores/localVpn";
import { podeNoPerfil } from "@/types/roles";
import { BotaoDoGoogle } from "./GoogleButton";
import { ConfiguracaoDoServidor } from "./ServerSettings";
import { LocalAccountsModal } from "./LocalAccountsModal";
import { ConfiguracaoDaVpn } from "@/features/vpn/VpnSettings";

interface Props {
  /**
   * Reopened by the sidebar gear, already with an active session.
   */
  aberto?: boolean;
  aoFechar?: () => void;
  /**
   * Open the job manager (only appears with permission).
   */
  aoAbrirCargos?: () => void;
  /** Direct entry: the sidebar VPN button opens the VPN tab. */
  abaInicial?: "guest" | "account" | "config" | "vpn";
}

type Aba = "guest" | "account" | "config" | "vpn";

export function EntradaModal({
  aberto = false,
  abaInicial,
  aoFechar,
  aoAbrirCargos,
}: Props) {
  const { t, i18n } = useTranslation();
  const autenticado = useCall((state) => state.autenticado);
  const nomeAtual = useCall((state) => state.nome);
  const error = useCall((state) => state.erroDeAutenticacao);
  const entrandoSozinho = useCall((state) => state.entrandoSozinho);
  const modo = useCall((state) => state.modo);
  const perfil = useCall((state) => state.perfil);
  const google = useCall((state) => state.google);
  const googleClientId = useCall((state) => state.googleClientId);
  const convidados = useCall((state) => state.convidados);
  const senhaMinima = useCall((state) => state.senhaMinima);
  const sessaoExpirada = useCall((state) => state.sessaoExpirada);
  // With the local VPN on (host) or joined, the embedded server is no longer
  // the address this machine should use: joining points at the host and
  // hosting must stay put, so the Server section is hidden while it is up.
  const vpnLocalAtiva = useLocalVpn(
    (state) =>
      state.mode !== "off" &&
      (state.phase === "connecting" || state.phase === "connected"),
  );
  // Local VPN join: the page is served by our local server but the data comes
  // from the host. Its local accounts belong to the host, not to this screen.
  const servidorRemoto = (() => {
    try {
      const salvo = localStorage.getItem(STORAGE.servidor);
      return Boolean(
        salvo && salvo.replace(/\/$/, "") !== location.origin.replace(/\/$/, ""),
      );
    } catch {
      return false;
    }
  })();

  const server = modo === "servidor";
  // Real account (guest also has a profile, but without `id`): this is the one
  // get the summary with nickname and login in the Account tab.
  const contaPropria = autenticado && Boolean(perfil?.id);
  const [aba, setAba] = useState<Aba>(server ? "account" : "guest");
  // The sidebar opens the VPN tab; an explicit request must win over the
  // "account" auto-selection below while the modal stays open.
  const abaPedida = useRef<Aba | null>(null);
  useEffect(() => {
    if (!aberto) {
      abaPedida.current = null;
      return;
    }
    if (!abaInicial) return;
    abaPedida.current = abaInicial;
    setAba(abaInicial);
  }, [aberto, abaInicial]);
  // A local host/account reopens the modal on the Account tab so the local
  // account administration is at hand; a guest stays on the guest tab.
  useEffect(() => {
    if (contaPropria && !abaPedida.current) setAba("account");
  }, [contaPropria]);
  const [lembrado, setLembrado] = useState(() => nomeLembrado());
  const [name, setNome] = useState(
    () => localStorage.getItem(STORAGE.nome) ?? "",
  );
  const [usuario, setUsuario] = useState("");
  const [password, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [lembrar, setLembrar] = useState(true);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const [contasAbertas, setContasAbertas] = useState(false);
  const avatarInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) setContasAbertas(false);
  }, [aberto]);

  // Account identity (Account tab): free nickname, login with a deadline.
  const [exibicao, setExibicao] = useState(perfil?.exibicao ?? "");
  const [novoUsuario, setNovoUsuario] = useState(perfil?.usuario ?? "");
  const [senhaDaTroca, setSenhaDaTroca] = useState("");
  const salvando = useIdentity((state) => state.salvando);
  const erroDeIdentidade = useIdentity((state) => state.erro);

  const exibicaoAtual = perfil?.exibicao ?? perfil?.usuario ?? "";
  const proximaTroca = perfil?.troca?.proximaEm ?? null;
  const podeTrocarLogin = Boolean(perfil) && !proximaTroca;
  const diasDaTroca = perfil?.troca?.dias ?? 30;
  const prazoDoLogin = !perfil
    ? ""
    : proximaTroca
      ? t("auth.account.changeAvailableOn", {
          data: new Intl.DateTimeFormat(i18n.language, {
            dateStyle: "short",
          }).format(new Date(proximaTroca)),
        })
      : t("auth.account.changeCooldown", { count: diasDaTroca });

  // The profile arrives after the first render and changes again after a
  // exchange: the fields follow what the server confirmed.
  useEffect(() => setExibicao(exibicaoAtual), [exibicaoAtual]);
  useEffect(() => setNovoUsuario(perfil?.usuario ?? ""), [perfil?.usuario]);

  const salvarExibicao = () => {
    const clean = exibicao.trim();
    if (!clean || clean === exibicaoAtual) return;
    setDisplayName(clean);
  };

  const trocarLogin = () => {
    const clean = novoUsuario.trim();
    if (!podeTrocarLogin || !clean || clean === perfil?.usuario) return;
    trocarUsuario(clean, senhaDaTroca);
  };

  // With an active session, the modal only appears when requested, and then you can close it.
  if (autenticado && !aberto) return null;
  // Entering the name/session remembered: nothing to ask.
  if (!autenticado && entrandoSozinho) return null;
  const podeFechar = autenticado && Boolean(aoFechar);

  // The temporary-name tab belongs to entering/keeping a guest. Once a real
  // account is signed in, it disappears; a guest keeps it to edit the name/avatar.
  const mostrarConvidado =
    (!server || convidados) && (!autenticado || Boolean(perfil?.convidado));
  const abas: { id: Aba; rotulo: string }[] = [
    ...(mostrarConvidado
      ? [
          {
            id: "guest" as const,
            rotulo: t(server ? "account.guest" : "account.temporaryName"),
          },
        ]
      : []),
    { id: "account", rotulo: t("account.title") },
    { id: "config", rotulo: t("config.title") },
    // Always present: the browser/mobile sees the "download the desktop app"
    // notice instead of controls that cannot work there.
    { id: "vpn", rotulo: t("config.vpn") },
  ];
  const abaAtual = abas.some((item) => item.id === aba)
    ? aba
    : (abas[0]?.id ?? "account");

  const entrarVisitante = (event: FormEvent) => {
    event.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    localStorage.setItem(STORAGE.nome, clean);
    if (clean !== nomeAtual) entrarComoVisitante(clean);
    setLembrado(clean);
  };

  // Entering the form respects the tab: he tries to enter the account, does not turn
  // a guest by accident. With an active session there is only the summary, and there each
  // action has its button — Enter should not try to enter again.
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (autenticado && perfil?.id) return;
    if (abaAtual === "guest") entrarVisitante(event);
    else if (abaAtual === "account" && !(server && autenticado))
      comConta("login");
  };

  const comConta = (tipo: "login" | "register") => {
    const clean = usuario.trim();
    if (!clean) {
      setErroLocal(t("auth.errors.usernameRequired"));
      return;
    }
    if (password.length < senhaMinima) {
      setErroLocal(t("auth.errors.passwordMin", { min: senhaMinima }));
      return;
    }
    if (tipo === "register" && password !== confirmacao) {
      setErroLocal(t("auth.errors.passwordMismatch"));
      return;
    }
    setErroLocal(null);
    // Always calls: even if the name matches a guest, it is now a
    // account attempt (and the server decides).
    entrarComConta(tipo, clean, password, lembrar);
  };

  const cargoDestaque = perfil?.dono
    ? { nome: t("auth.account.owner"), cor: "#f0c674" }
    : (perfil?.cargos[0] ?? null);
  // Roles belong to server mode; in local mode the host manages only the local
  // accounts, not a role hierarchy.
  const podeGerenciar =
    server &&
    (podeNoPerfil(perfil, "gerenciar_cargos") ||
      podeNoPerfil(perfil, "gerenciar_membros"));

  return (
    <>
      <div className="modal-backdrop" data-testid="modal-entrada">
        <form className="modal" onSubmit={send}>
          {podeFechar && (
            <button
              type="button"
              className="modal-close"
              aria-label={t("auth.close")}
              data-testid="fechar-entrada"
              onClick={aoFechar}
            >
              ×
            </button>
          )}
          <span className="eyebrow">
            {contaPropria
              ? t("auth.eyebrow.account")
              : autenticado && perfil?.convidado
                ? t("auth.eyebrow.guest")
                : server
                  ? t("auth.eyebrow.serverAccount")
                  : t("auth.eyebrow.enter")}
          </span>
          <h2>
            {contaPropria
              ? t("auth.title.account")
              : autenticado && perfil?.convidado
                ? t("auth.title.guest")
                : t("auth.title.login")}
          </h2>

          {sessaoExpirada && (
            <p
              className="modal-hint"
              role="alert"
              data-testid="sessao-expirada"
            >
              {sessaoExpirada}
            </p>
          )}

          <div className="auth-tabs">
            {abas.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`auth-tab ${abaAtual === item.id ? "active" : ""}`}
                data-testid={
                  item.id === "config"
                    ? "aba-configuracao"
                    : item.id === "vpn"
                      ? "aba-vpn"
                      : item.id === "account"
                        ? "aba-conta"
                        : item.id === "guest"
                          ? "aba-convidado"
                          : undefined
                }
                onClick={() => {
                  setAba(item.id);
                  setErroLocal(null);
                }}
              >
                {item.rotulo}
              </button>
            ))}
          </div>

          {abaAtual === "config" ? (
            <div>
              <SeletorDeIdioma />
              <ConfiguracaoDeAtalhos />
              <ConfiguracaoDeNotificacoes />
              <ConfiguracaoDeAtualizacoes />
              {lembrado && (
                <p className="modal-hint">
                  <Trans
                    i18nKey="auth.rememberedDevice"
                    values={{ nome: lembrado }}
                    components={{ b: <b /> }}
                  />{" "}
                  <button
                    type="button"
                    className="link-button"
                    data-testid="esquecer-nome"
                    onClick={() => {
                      forgetName();
                      setLembrado(null);
                    }}
                  >
                    {t("auth.forgetName")}
                  </button>
                </p>
              )}
            </div>
          ) : abaAtual === "vpn" ? (
            <ConfiguracaoDaVpn />
          ) : abaAtual === "guest" ? (
            <div className="auth-guest">
              {!server && autenticado && !contaPropria && (
                <div
                  className="conta-resumo"
                  data-testid="conta-resumo-convidado"
                >
                  <p className="modal-hint conta-resumo__avatar-hint">
                    {t("auth.account.avatarHint")}
                  </p>
                  <div className="conta-resumo__pessoa">
                    <button
                      type="button"
                      className="conta-resumo__avatar"
                      data-testid="botao-avatar"
                      aria-label={t("auth.account.avatarUpload")}
                      disabled={salvando}
                      onClick={() => avatarInput.current?.click()}
                    >
                      <UserAvatar
                        name={perfil?.exibicao ?? perfil?.usuario ?? name}
                        avatar={perfil?.avatar}
                        avatarMime={perfil?.avatarMime}
                      />
                      <span
                        className="conta-resumo__avatar-overlay"
                        aria-hidden="true"
                      >
                        <Icone nome="lapis" tamanho={20} />
                      </span>
                    </button>
                  </div>

                  <input
                    ref={avatarInput}
                    id="avatarInput"
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp"
                    hidden
                    disabled={salvando}
                    data-testid="entrada-avatar"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadAvatar(file).catch(() => undefined);
                      event.target.value = "";
                    }}
                  />

                  {erroDeIdentidade && (
                    <p
                      className="modal-hint conta-identidade__erro"
                      role="alert"
                      data-testid="erro-identidade"
                    >
                      {erroDeIdentidade}
                    </p>
                  )}
                </div>
              )}

              <label htmlFor="nameInput">{t("auth.guest.nameLabel")}</label>
              <input
                id="nameInput"
                autoFocus
                maxLength={20}
                autoComplete="off"
                placeholder={t("auth.guest.namePlaceholder")}
                value={name}
                data-testid="entrada-nome"
                onChange={(event) => setNome(event.target.value)}
              />
              <button
                className="primary-button"
                type="submit"
                data-testid="botao-visitante"
              >
                {autenticado
                  ? t("auth.guest.saveName")
                  : t("auth.guest.continue")}
              </button>
              {!convidados && server && (
                <p className="modal-hint">{t("auth.guest.disabled")}</p>
              )}
              {modo === "local" && !servidorRemoto && perfil?.dono && (
                <button
                  type="button"
                  className="secondary-button"
                  data-testid="abrir-contas-locais"
                  onClick={() => setContasAbertas(true)}
                  style={{ width: "100%" }}
                >
                  {t("auth.account.localAccounts")}
                </button>
              )}
            </div>
          ) : contaPropria && perfil ? (
            <div className="conta-resumo" data-testid="conta-resumo">
              <div className="conta-resumo__pessoa">
                <button
                  type="button"
                  className="conta-resumo__avatar"
                  data-testid="botao-avatar"
                  aria-label={t("auth.account.avatarUpload")}
                  disabled={salvando}
                  onClick={() => avatarInput.current?.click()}
                >
                  <UserAvatar
                    name={perfil.exibicao ?? perfil.usuario}
                    avatar={perfil.avatar}
                    avatarMime={perfil.avatarMime}
                  />
                  <span
                    className="conta-resumo__avatar-overlay"
                    aria-hidden="true"
                  >
                    <Icone nome="lapis" tamanho={20} />
                  </span>
                </button>
                <div className="conta-resumo__identidade">
                  <div className="conta-resumo__titulo">
                    <strong>{perfil.exibicao ?? perfil.usuario}</strong>
                    <EtiquetaDeCargo cargo={cargoDestaque} />
                  </div>
                  {perfil.exibicao && perfil.exibicao !== perfil.usuario && (
                    <small>@{perfil.usuario}</small>
                  )}
                  {perfil.email && <small>{perfil.email}</small>}
                </div>
              </div>
              <input
                ref={avatarInput}
                id="avatarInput"
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                hidden
                disabled={salvando}
                data-testid="entrada-avatar"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadAvatar(file).catch(() => undefined);
                  event.target.value = "";
                }}
              />
              <p className="modal-hint conta-resumo__avatar-hint">
                {t("auth.account.avatarHint")}
              </p>

              <div className="conta-identidade" data-testid="conta-identidade">
                <label htmlFor="exibicaoInput">
                  {t("auth.account.displayName")}
                </label>
                <div className="conta-identidade__linha">
                  <input
                    id="exibicaoInput"
                    maxLength={20}
                    autoComplete="nickname"
                    placeholder={t("auth.account.displayNamePlaceholder")}
                    value={exibicao}
                    data-testid="entrada-exibicao"
                    onChange={(event) => setExibicao(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      salvarExibicao();
                    }}
                  />
                  <button
                    type="button"
                    className="secondary-button"
                    data-testid="salvar-exibicao"
                    disabled={
                      salvando || !exibicao.trim() || exibicao === exibicaoAtual
                    }
                    onClick={salvarExibicao}
                  >
                    {t("common.save")}
                  </button>
                </div>
                <p className="modal-hint">
                  <Trans
                    i18nKey="auth.account.displayNameHint"
                    components={{ b: <b /> }}
                  />
                </p>

                <label htmlFor="novoUsuarioInput">
                  {t("auth.account.username")}
                </label>
                <div className="conta-identidade__linha">
                  <input
                    id="novoUsuarioInput"
                    maxLength={20}
                    autoComplete="username"
                    value={novoUsuario}
                    data-testid="entrada-novo-usuario"
                    disabled={!podeTrocarLogin}
                    onChange={(event) => setNovoUsuario(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      trocarLogin();
                    }}
                  />
                  <button
                    type="button"
                    className="secondary-button"
                    data-testid="salvar-usuario"
                    disabled={
                      !podeTrocarLogin ||
                      salvando ||
                      !novoUsuario.trim() ||
                      novoUsuario === perfil.usuario
                    }
                    onClick={trocarLogin}
                  >
                    {t("auth.account.change")}
                  </button>
                </div>
                {podeTrocarLogin && perfil.comSenha !== false && (
                  <>
                    <label htmlFor="senhaDaTrocaInput">
                      {t("auth.account.currentPassword")}
                    </label>
                    <input
                      id="senhaDaTrocaInput"
                      type="password"
                      autoComplete="current-password"
                      value={senhaDaTroca}
                      data-testid="entrada-senha-troca"
                      onChange={(event) => setSenhaDaTroca(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter") return;
                        event.preventDefault();
                        trocarLogin();
                      }}
                    />
                  </>
                )}
                <p className="modal-hint" data-testid="prazo-do-usuario">
                  {prazoDoLogin}
                </p>
                {erroDeIdentidade && (
                  <p
                    className="modal-hint conta-identidade__erro"
                    role="alert"
                    data-testid="erro-identidade"
                  >
                    {erroDeIdentidade}
                  </p>
                )}
              </div>

              <div className="auth-actions">
                {modo === "local" && !servidorRemoto && perfil.dono && (
                  <button
                    type="button"
                    className="secondary-button"
                    data-testid="abrir-contas-locais"
                    onClick={() => setContasAbertas(true)}
                  >
                    {t("auth.account.localAccounts")}
                  </button>
                )}
                {podeGerenciar && aoAbrirCargos && (
                  <button
                    type="button"
                    className="secondary-button"
                    data-testid="abrir-cargos"
                    onClick={aoAbrirCargos}
                  >
                    {t("auth.account.manageRoles")}
                  </button>
                )}
                <button
                  type="button"
                  className="primary-button"
                  data-testid="sair-da-conta"
                  onClick={() => sairDaConta()}
                >
                  {t("auth.account.logout")}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="usernameInput">{t("auth.login.username")}</label>
              <input
                id="usernameInput"
                maxLength={20}
                autoComplete="username"
                placeholder={t("auth.login.usernamePlaceholder")}
                value={usuario}
                data-testid="entrada-usuario"
                onChange={(event) => setUsuario(event.target.value)}
              />
              <label htmlFor="passwordInput">{t("auth.login.password")}</label>
              <input
                id="passwordInput"
                type="password"
                minLength={senhaMinima}
                autoComplete="current-password"
                placeholder={t("auth.login.passwordPlaceholder", {
                  min: senhaMinima,
                })}
                value={password}
                data-testid="entrada-senha"
                onChange={(event) => setSenha(event.target.value)}
              />
              {/*
               * Always, in both modes: "Create account" checks both passwords —
               *                 in local mode the field was missing and the account was never created.
               */}
              <label htmlFor="passwordConfirm">
                {t("auth.login.confirmPassword")}
              </label>
              <input
                id="passwordConfirm"
                type="password"
                autoComplete="new-password"
                value={confirmacao}
                data-testid="entrada-senha-confirmacao"
                onChange={(event) => setConfirmacao(event.target.value)}
              />
              {server && (
                <>
                  <label className="panel-check">
                    <input
                      type="checkbox"
                      checked={lembrar}
                      data-testid="manter-conectado"
                      onChange={(event) => setLembrar(event.target.checked)}
                    />
                    <span>{t("auth.login.keepConnected")}</span>
                  </label>
                </>
              )}
              <div className="auth-actions">
                <button
                  className="secondary-button"
                  type="button"
                  data-testid="botao-registrar"
                  onClick={() => comConta("register")}
                >
                  {t("auth.login.createAccount")}
                </button>
                <button
                  className="primary-button"
                  type="button"
                  data-testid="botao-entrar"
                  onClick={() => comConta("login")}
                >
                  {t("auth.login.signIn")}
                </button>
              </div>
              {server && google && googleClientId && (
                <BotaoDoGoogle clientId={googleClientId} lembrar={lembrar} />
              )}

              {erroLocal && (
                <p className="modal-hint" data-testid="erro-local" role="alert">
                  {erroLocal}
                </p>
              )}
              {error && (
                <p
                  className="modal-hint"
                  data-testid="erro-autenticacao"
                  role="alert"
                >
                  {error}
                </p>
              )}
              <p className="modal-hint">
                {server
                  ? t("auth.login.serverHint")
                  : t("auth.login.localHint")}
              </p>
              {!vpnLocalAtiva && <ConfiguracaoDoServidor />}
            </div>
          )}
        </form>
      </div>
      <LocalAccountsModal
        aberto={aberto && contasAbertas}
        aoFechar={() => setContasAbertas(false)}
      />
    </>
  );
}
