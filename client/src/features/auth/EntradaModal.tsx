import "./EntradaModal.css";
import "@/components/Modal.css";
import "@/styles/acoes.css";
import { useEffect, useState, type FormEvent } from "react";
import { Trans, useTranslation } from "react-i18next";
import { ARMAZENAMENTO } from "@/config";
import { ConfiguracaoDeAtalhos } from "@/features/atalhos/ConfiguracaoDeAtalhos";
import { ConfiguracaoDeNotificacoes } from "@/features/notificacoes/ConfiguracaoDeNotificacoes";
import { SeletorDeIdioma } from "@/features/idioma/SeletorDeIdioma";
import { EtiquetaDeCargo } from "@/features/cargos/EtiquetaDeCargo";
import { iniciais } from "@/lib/formato";
import { definirExibicao, trocarUsuario } from "@/lib/identidade/cliente";
import { esquecerNome, nomeLembrado } from "@/lib/identidade/nomeLembrado";
import {
  entrarComConta,
  entrarComoVisitante,
  sairDaConta,
} from "@/lib/runtime";
import { useChamada } from "@/stores/chamada";
import { useIdentidade } from "@/stores/identidade";
import { podeNoPerfil } from "@/types/cargos";
import { BotaoDoGoogle } from "./BotaoDoGoogle";
import { ConfiguracaoDoServidor } from "./ConfiguracaoDoServidor";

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
}

type Aba = "guest" | "account" | "config";

export function EntradaModal({
  aberto = false,
  aoFechar,
  aoAbrirCargos,
}: Props) {
  const { t, i18n } = useTranslation();
  const autenticado = useChamada((estado) => estado.autenticado);
  const nomeAtual = useChamada((estado) => estado.nome);
  const erro = useChamada((estado) => estado.erroDeAutenticacao);
  const entrandoSozinho = useChamada((estado) => estado.entrandoSozinho);
  const modo = useChamada((estado) => estado.modo);
  const perfil = useChamada((estado) => estado.perfil);
  const google = useChamada((estado) => estado.google);
  const googleClientId = useChamada((estado) => estado.googleClientId);
  const convidados = useChamada((estado) => estado.convidados);
  const senhaMinima = useChamada((estado) => estado.senhaMinima);
  const sessaoExpirada = useChamada((estado) => estado.sessaoExpirada);

  const servidor = modo === "servidor";
  // Real account (guest also has a profile, but without `id`): this is the one
  // get the summary with nickname and login in the Account tab.
  const contaPropria = autenticado && Boolean(perfil?.id);
  const [aba, setAba] = useState<Aba>(servidor ? "account" : "guest");
  const [lembrado, setLembrado] = useState(() => nomeLembrado());
  const [nome, setNome] = useState(
    () => localStorage.getItem(ARMAZENAMENTO.nome) ?? "",
  );
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [lembrar, setLembrar] = useState(true);
  const [erroLocal, setErroLocal] = useState<string | null>(null);

  // Account identity (Account tab): free nickname, login with a deadline.
  const [exibicao, setExibicao] = useState(perfil?.exibicao ?? "");
  const [novoUsuario, setNovoUsuario] = useState(perfil?.usuario ?? "");
  const [senhaDaTroca, setSenhaDaTroca] = useState("");
  const salvando = useIdentidade((estado) => estado.salvando);
  const erroDeIdentidade = useIdentidade((estado) => estado.erro);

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
    const limpo = exibicao.trim();
    if (!limpo || limpo === exibicaoAtual) return;
    definirExibicao(limpo);
  };

  const trocarLogin = () => {
    const limpo = novoUsuario.trim();
    if (!podeTrocarLogin || !limpo || limpo === perfil?.usuario) return;
    trocarUsuario(limpo, senhaDaTroca);
  };

  // With an active session, the modal only appears when requested, and then you can close it.
  if (autenticado && !aberto) return null;
  // Entering the name/session remembered: nothing to ask.
  if (!autenticado && entrandoSozinho) return null;
  const podeFechar = autenticado && Boolean(aoFechar);

  const abas: { id: Aba; rotulo: string }[] = servidor
    ? [
        ...(convidados && !autenticado
          ? [{ id: "guest" as const, rotulo: t("account.guest") }]
          : []),
        { id: "account", rotulo: t("account.title") },
        { id: "config", rotulo: t("config.title") },
      ]
    : [
        { id: "guest", rotulo: t("account.temporaryName") },
        { id: "account", rotulo: t("account.title") },
        { id: "config", rotulo: t("config.title") },
      ];
  const abaAtual = abas.some((item) => item.id === aba)
    ? aba
    : (abas[0]?.id ?? "account");

  const entrarVisitante = (evento: FormEvent) => {
    evento.preventDefault();
    const limpo = nome.trim();
    if (!limpo) return;
    localStorage.setItem(ARMAZENAMENTO.nome, limpo);
    if (limpo !== nomeAtual) entrarComoVisitante(limpo);
    setLembrado(limpo);
    aoFechar?.();
  };

  // Entering the form respects the tab: he tries to enter the account, does not turn
  // a guest by accident. With an active session there is only the summary, and there each
  // action has its button — Enter should not try to enter again.
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    if (autenticado && perfil?.id) return;
    if (abaAtual === "guest") entrarVisitante(evento);
    else if (abaAtual === "account" && !(servidor && autenticado))
      comConta("login");
  };

  const comConta = (tipo: "login" | "register") => {
    const limpo = usuario.trim();
    if (!limpo) {
      setErroLocal(t("auth.errors.usernameRequired"));
      return;
    }
    if (senha.length < senhaMinima) {
      setErroLocal(t("auth.errors.passwordMin", { min: senhaMinima }));
      return;
    }
    if (tipo === "register" && senha !== confirmacao) {
      setErroLocal(t("auth.errors.passwordMismatch"));
      return;
    }
    setErroLocal(null);
    // Always calls: even if the name matches a guest, it is now a
    // account attempt (and the server decides).
    entrarComConta(tipo, limpo, senha, lembrar);
    aoFechar?.();
  };

  const cargoDestaque = perfil?.dono
    ? { nome: t("auth.account.owner"), cor: "#f0c674" }
    : (perfil?.cargos[0] ?? null);
  const podeGerenciar =
    podeNoPerfil(perfil, "gerenciar_cargos") ||
    podeNoPerfil(perfil, "gerenciar_membros");

  return (
    <div className="modal-backdrop" data-testid="modal-entrada">
      <form className="modal" onSubmit={enviar}>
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
              : servidor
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
          <p className="modal-hint" role="alert" data-testid="sessao-expirada">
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
                  : item.id === "account"
                    ? "aba-conta"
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
                    esquecerNome();
                    setLembrado(null);
                  }}
                >
                  {t("auth.forgetName")}
                </button>
              </p>
            )}
          </div>
        ) : abaAtual === "guest" ? (
          <div>
            <label htmlFor="nameInput">{t("auth.guest.nameLabel")}</label>
            <input
              id="nameInput"
              autoFocus
              maxLength={20}
              autoComplete="off"
              placeholder={t("auth.guest.namePlaceholder")}
              value={nome}
              data-testid="entrada-nome"
              onChange={(evento) => setNome(evento.target.value)}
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
            {!convidados && servidor && (
              <p className="modal-hint">{t("auth.guest.disabled")}</p>
            )}
          </div>
        ) : contaPropria && perfil ? (
          <div className="conta-resumo" data-testid="conta-resumo">
            <div className="conta-resumo__pessoa">
              <span className="avatar avatar-coral" aria-hidden="true">
                {iniciais(perfil.exibicao ?? perfil.usuario)}
              </span>
              <span>
                <strong>{perfil.exibicao ?? perfil.usuario}</strong>
                <small>
                  {perfil.dono
                    ? t("auth.account.owner")
                    : perfil.cargos.length
                      ? perfil.cargos.map((cargo) => cargo.nome).join(" · ")
                      : t("auth.account.noRole")}
                  {/*
 * The login remains visible when the nickname is different: that's why
 *                       that the person enters.
 */}
                  {perfil.exibicao && perfil.exibicao !== perfil.usuario && (
                    <> · @{perfil.usuario}</>
                  )}
                </small>
              </span>
            </div>
            <EtiquetaDeCargo cargo={cargoDestaque} />
            {perfil.email && <p className="modal-hint">{perfil.email}</p>}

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
                  onChange={(evento) => setExibicao(evento.target.value)}
                  onKeyDown={(evento) => {
                    if (evento.key !== "Enter") return;
                    evento.preventDefault();
                    salvarExibicao();
                  }}
                />
                <button
                  type="button"
                  className="secondary-button"
                  data-testid="salvar-exibicao"
                  disabled={salvando || !exibicao.trim() || exibicao === exibicaoAtual}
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
                  onChange={(evento) => setNovoUsuario(evento.target.value)}
                  onKeyDown={(evento) => {
                    if (evento.key !== "Enter") return;
                    evento.preventDefault();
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
                    onChange={(evento) => setSenhaDaTroca(evento.target.value)}
                    onKeyDown={(evento) => {
                      if (evento.key !== "Enter") return;
                      evento.preventDefault();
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
              onChange={(evento) => setUsuario(evento.target.value)}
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
              value={senha}
              data-testid="entrada-senha"
              onChange={(evento) => setSenha(evento.target.value)}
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
              onChange={(evento) => setConfirmacao(evento.target.value)}
            />
            {servidor && (
              <>
                <label className="panel-check">
                  <input
                    type="checkbox"
                    checked={lembrar}
                    data-testid="manter-conectado"
                    onChange={(evento) => setLembrar(evento.target.checked)}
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
            {servidor && google && googleClientId && (
              <BotaoDoGoogle clientId={googleClientId} lembrar={lembrar} />
            )}

            {erroLocal && (
              <p className="modal-hint" data-testid="erro-local" role="alert">
                {erroLocal}
              </p>
            )}
            {erro && (
              <p
                className="modal-hint"
                data-testid="erro-autenticacao"
                role="alert"
              >
                {erro}
              </p>
            )}
            <p className="modal-hint">
              {servidor
                ? t("auth.login.serverHint")
                : t("auth.login.localHint")}
            </p>
            <ConfiguracaoDoServidor />
          </div>
        )}
      </form>
    </div>
  );
}
