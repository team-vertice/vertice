// Sinalização: WebSocket, batimento e retomada de vaga.
//
// Duas regras nasceram de bugs reais e precisam sobreviver a qualquer
// refatoração: (1) a queda do WebSocket NÃO derruba as conexões de mídia, que
// continuam vivas; (2) ao reconectar, tenta-se retomar a mesma vaga, e só
// quando isso falha é que se entra de novo do zero.
import { CONEXAO, PROTOCOLO, VERSAO } from "@/config";
import { i18n } from "@/i18n";
import { traduzirMensagemDoServidor } from "@/lib/mensagensDoServidor";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

type Ouvinte = (mensagem: MensagemDoServidor) => void;

export interface EstadoDaSinalizacao {
  conectado: boolean;
  reconectando: boolean;
  desistiu: boolean;
  /** Preenchido quando o outro lado não é um servidor Vértice compatível.
   *  Reconectar não resolve, então o app para de tentar. */
  incompativel?: string;
}

/**
 * Em produção o cliente é servido pelo próprio servidor, então basta falar com
 * a origem da página. Em `pnpm dev:client` o Vite serve o front-end de outra
 * porta, e aí VITE_SERVIDOR aponta para onde a sinalização está de fato.
 */
function enderecoDoServidor(): string {
  const configurado = import.meta.env.VITE_SERVIDOR;
  if (configurado) return configurado.replace(/^http/, "ws").replace(/\/$/, "");
  const protocolo = location.protocol === "https:" ? "wss" : "ws";
  return `${protocolo}://${location.host}`;
}

/** O mesmo servidor, por HTTP: é por onde sobem e descem os arquivos do chat. */
export function enderecoHttpDoServidor(): string {
  return enderecoDoServidor().replace(/^ws/, "http");
}

export class ClienteDeSinalizacao {
  /** Público só para leitura nos roteiros de teste; o app usa enviar(). */
  socket: WebSocket | null = null;
  private ouvintes = new Set<Ouvinte>();
  private mudancas = new Set<(estado: EstadoDaSinalizacao) => void>();
  private ultimaMensagem = Date.now();
  private vigia: number | null = null;
  private desistir: number | null = null;

  /** Credenciais e vaga são guardadas só em memória, para a reconexão. */
  credenciais: MensagemDoCliente | null = null;
  token: string | null = null;
  /** Token opaco da vaga (retomada de sala); separado do JWT de acesso. */
  seatToken: string | null = null;
  /** Refresh do modo servidor; o access JWT fica em `token`. */
  refreshToken: string | null = null;
  salaParaRetomar: string | null = null;

  estado: EstadoDaSinalizacao = {
    conectado: false,
    reconectando: false,
    desistiu: false,
  };

  /** Quem está do outro lado, depois do aperto de mão. */
  servidor: { protocolo: number; versao: string } | null = null;
  private apresentado = false;
  private relogioDaLatencia: number | null = null;
  private latencia: number | null = null;
  private aoMedir: ((ms: number | null) => void) | null = null;

  conectar(): void {
    const socket = new WebSocket(enderecoDoServidor());
    this.socket = socket;
    this.ultimaMensagem = Date.now();

    socket.addEventListener("open", () => {
      this.atualizar({ conectado: true, reconectando: false, desistiu: false });
      if (this.desistir) clearTimeout(this.desistir);

      // Aperto de mão antes de qualquer outra coisa: o servidor só conversa
      // depois de saber quem chegou, e nós só confiamos depois de saber onde
      // chegamos.
      this.apresentado = false;
      this.enviar({ type: "cliente", protocolo: PROTOCOLO, versao: VERSAO });
      this.medirLatencia();

      if (this.seatToken && this.salaParaRetomar) {
        this.enviar({ type: "retomar", token: this.seatToken });
        return;
      }
      // Servidor publicado: primeiro tenta a sessão que sobreviveu ao reload.
      if (this.refreshToken) {
        this.enviar({ type: "renovar", refresh: this.refreshToken });
        return;
      }
      if (this.token) {
        this.enviar({ type: "autenticar", token: this.token });
        return;
      }
      if (this.credenciais) {
        this.enviar(this.credenciais);
        if (this.salaParaRetomar)
          this.enviar({ type: "join-room", code: this.salaParaRetomar });
      }
    });

    socket.addEventListener("message", ({ data }) => {
      this.ultimaMensagem = Date.now();
      let mensagem: MensagemDoServidor;
      try {
        mensagem = JSON.parse(String(data)) as MensagemDoServidor;
      } catch (erro) {
        console.error("Mensagem do servidor ignorada:", erro);
        return;
      }
      if (mensagem.type === "vertice") {
        this.servidor = { protocolo: mensagem.protocolo, versao: mensagem.versao };
        this.apresentado = mensagem.protocolo === PROTOCOLO;
        if (!this.apresentado) {
          this.recusar(
            i18n.t("incompatibility.versionMismatch", {
              versaoServidor: mensagem.versao,
              protocoloServidor: mensagem.protocolo,
              versaoApp: VERSAO,
              protocoloApp: PROTOCOLO,
            }),
          );
          return;
        }
      }
      if (mensagem.type === "incompativel") {
        this.recusar(traduzirMensagemDoServidor(mensagem.message));
        return;
      }
      if (mensagem.type === "eco") {
        this.registrarLatencia(Date.now() - mensagem.t);
        return;
      }
      // O batimento é respondido aqui: mantém o canal vivo atravessando proxies.
      if (mensagem.type === "ping") {
        this.enviar({ type: "pong" });
        return;
      }
      for (const ouvinte of this.ouvintes) ouvinte(mensagem);
    });

    socket.addEventListener("close", () => {
      this.pararDeMedir();
      // Incompatibilidade não se resolve tentando de novo: insistir só
      // esconderia a mensagem que explica o que fazer.
      if (this.estado.incompativel) return;
      this.atualizar({ conectado: false, reconectando: true, desistiu: false });
      if (this.desistir) clearTimeout(this.desistir);
      this.desistir = window.setTimeout(() => {
        if (!this.estado.reconectando) return;
        this.token = null;
        this.atualizar({ conectado: false, reconectando: false, desistiu: true });
      }, CONEXAO.limiteParaDesistir);
      window.setTimeout(() => this.conectar(), CONEXAO.esperaParaReconectar);
    });

    this.vigia ??= window.setInterval(() => {
      if (this.socket?.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.ultimaMensagem < CONEXAO.silencioAceitavel) return;
      console.warn("Sem sinal do servidor; reconectando.");
      this.socket.close();
    }, CONEXAO.intervaloDoVigia);
  }

  /** Encerra de vez, guardando o motivo para a interface explicar. */
  private recusar(motivo: string): void {
    console.error("Servidor recusado:", motivo);
    this.atualizar({
      conectado: false,
      reconectando: false,
      desistiu: true,
      incompativel: motivo,
    });
    if (this.vigia) clearInterval(this.vigia);
    this.vigia = null;
    try {
      this.socket?.close();
    } catch {
      /* já estava fechando */
    }
  }

  /**
   * Mede o tempo de ida e volta até o servidor. O carimbo vai e volta sem ser
   * tocado, então não importa se os relógios das duas máquinas discordam.
   */
  private medirLatencia(): void {
    this.pararDeMedir();
    const medir = () => {
      if (this.socket?.readyState !== WebSocket.OPEN) return;
      this.enviar({ type: "eco", t: Date.now() });
    };
    medir();
    this.relogioDaLatencia = window.setInterval(
      medir,
      CONEXAO.intervaloDaLatencia,
    );
  }

  private pararDeMedir(): void {
    if (this.relogioDaLatencia) clearInterval(this.relogioDaLatencia);
    this.relogioDaLatencia = null;
    this.latencia = null;
    this.aoMedir?.(null);
  }

  private registrarLatencia(ida: number): void {
    // Média com peso: uma medição ruim sozinha não pode fazer o número saltar.
    this.latencia =
      this.latencia === null
        ? ida
        : this.latencia * (1 - CONEXAO.pesoDaLatencia) +
          ida * CONEXAO.pesoDaLatencia;
    this.aoMedir?.(Math.round(this.latencia));
  }

  aoMedirLatencia(ouvinte: (ms: number | null) => void): void {
    this.aoMedir = ouvinte;
  }

  enviar(mensagem: MensagemDoCliente): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(mensagem));
    return true;
  }

  aoReceber(ouvinte: Ouvinte): () => void {
    this.ouvintes.add(ouvinte);
    return () => this.ouvintes.delete(ouvinte);
  }

  aoMudarEstado(ouvinte: (estado: EstadoDaSinalizacao) => void): () => void {
    this.mudancas.add(ouvinte);
    return () => this.mudancas.delete(ouvinte);
  }

  fechar(): void {
    this.socket?.close();
  }

  private atualizar(estado: EstadoDaSinalizacao): void {
    this.estado = estado;
    for (const ouvinte of this.mudancas) ouvinte(estado);
  }
}
