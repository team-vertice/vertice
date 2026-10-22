import { useState, type FormEvent } from "react";
import { ARMAZENAMENTO } from "@/config";
import { ConfiguracaoDeAtalhos } from "@/features/atalhos/ConfiguracaoDeAtalhos";
import { ConfiguracaoDeNotificacoes } from "@/features/notificacoes/ConfiguracaoDeNotificacoes";
import { esquecerNome, nomeLembrado } from "@/lib/identidade/nomeLembrado";
import { entrarComConta, entrarComoVisitante } from "@/lib/runtime";
import { useChamada } from "@/stores/chamada";
import { ConfiguracaoDoServidor } from "./ConfiguracaoDoServidor";

interface Props {
  /** Reaberto pela engrenagem da barra lateral, já com sessão ativa. */
  aberto?: boolean;
  aoFechar?: () => void;
}

export function EntradaModal({ aberto = false, aoFechar }: Props) {
  const autenticado = useChamada((estado) => estado.autenticado);
  const nomeAtual = useChamada((estado) => estado.nome);
  const erro = useChamada((estado) => estado.erroDeAutenticacao);
  const entrandoSozinho = useChamada((estado) => estado.entrandoSozinho);
  const [aba, setAba] = useState<"guest" | "account" | "config">("guest");
  const [lembrado, setLembrado] = useState(() => nomeLembrado());
  const [nome, setNome] = useState(
    () => localStorage.getItem(ARMAZENAMENTO.nome) ?? "",
  );
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");

  // Com sessão ativa o modal só aparece quando pedido, e aí dá para fechar.
  if (autenticado && !aberto) return null;
  // Entrando com o nome lembrado: nada a perguntar.
  if (!autenticado && entrandoSozinho) return null;
  const podeFechar = autenticado && Boolean(aoFechar);

  const entrarVisitante = (evento: FormEvent) => {
    evento.preventDefault();
    const limpo = nome.trim();
    if (!limpo) return;
    localStorage.setItem(ARMAZENAMENTO.nome, limpo);
    // Mesmo já autenticado: trocar o nome é entrar de novo com ele (e o
    // runtime o guarda no cookie para a próxima abertura).
    if (limpo !== nomeAtual) entrarComoVisitante(limpo);
    setLembrado(limpo);
    aoFechar?.();
  };

  const comConta = (tipo: "login" | "register") => {
    if (!usuario.trim() || senha.length < 4) return;
    entrarComConta(tipo, usuario.trim(), senha);
    aoFechar?.();
  };

  return (
    <div className="modal-backdrop" data-testid="modal-entrada">
      <form className="modal" onSubmit={entrarVisitante}>
        {podeFechar && (
          <button
            type="button"
            className="modal-close"
            aria-label="Fechar"
            data-testid="fechar-entrada"
            onClick={aoFechar}
          >
            ×
          </button>
        )}
        <span className="eyebrow">entre no vértice</span>
        <h2>Fale com sua sala.</h2>

        <div className="auth-tabs">
          <button
            type="button"
            className={`auth-tab ${aba === "guest" ? "active" : ""}`}
            onClick={() => setAba("guest")}
          >
            Nome temporário
          </button>
          <button
            type="button"
            className={`auth-tab ${aba === "account" ? "active" : ""}`}
            onClick={() => setAba("account")}
          >
            Conta
          </button>
          <button
            type="button"
            className={`auth-tab ${aba === "config" ? "active" : ""}`}
            data-testid="aba-configuracao"
            onClick={() => setAba("config")}
          >
            Configuração
          </button>
        </div>

        {aba === "config" ? (
          <div>
            <ConfiguracaoDeAtalhos />
            <ConfiguracaoDeNotificacoes />
            {lembrado && (
              <p className="modal-hint">
                Este dispositivo entra sozinho como <b>{lembrado}</b>.{" "}
                <button
                  type="button"
                  className="link-button"
                  data-testid="esquecer-nome"
                  onClick={() => {
                    esquecerNome();
                    setLembrado(null);
                  }}
                >
                  Esquecer meu nome
                </button>
              </p>
            )}
          </div>
        ) : aba === "guest" ? (
          <div>
            <label htmlFor="nameInput">Como podemos chamar você?</label>
            <input
              id="nameInput"
              autoFocus
              maxLength={20}
              autoComplete="off"
              placeholder="ex.: marina"
              value={nome}
              data-testid="entrada-nome"
              onChange={(evento) => setNome(evento.target.value)}
            />
          </div>
        ) : (
          <div>
            <label htmlFor="usernameInput">Nome de usuário</label>
            <input
              id="usernameInput"
              maxLength={20}
              autoComplete="username"
              placeholder="ex.: marina"
              value={usuario}
              data-testid="entrada-usuario"
              onChange={(evento) => setUsuario(evento.target.value)}
            />
            <label htmlFor="passwordInput">Senha</label>
            <input
              id="passwordInput"
              type="password"
              minLength={4}
              autoComplete="current-password"
              placeholder="mínimo 4 caracteres"
              value={senha}
              data-testid="entrada-senha"
              onChange={(evento) => setSenha(evento.target.value)}
            />
            <div className="auth-actions">
              <button
                className="secondary-button"
                type="button"
                data-testid="botao-registrar"
                onClick={() => comConta("register")}
              >
                Criar conta
              </button>
              <button
                className="primary-button"
                type="button"
                data-testid="botao-entrar"
                onClick={() => comConta("login")}
              >
                Entrar
              </button>
            </div>
          </div>
        )}

        {aba === "guest" && (
          <button className="primary-button" type="submit" data-testid="botao-visitante">
            {autenticado ? "Salvar nome" : "Continuar como visitante"}
          </button>
        )}

        {erro && (
          <p className="modal-hint" data-testid="erro-autenticacao" role="alert">
            {erro}
          </p>
        )}
        <p className="modal-hint">
          Contas ficam armazenadas somente enquanto o servidor estiver rodando.
        </p>
        <ConfiguracaoDoServidor />
      </form>
    </div>
  );
}
