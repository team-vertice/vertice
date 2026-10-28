// Signaling: WebSocket, beat and seat resumption.
//
// Duas regras nasceram de bugs reais e precisam sobreviver a qualquer
// refactoring: (1) WebSocket dropping does NOT drop media connections, which
// they remain alive; (2) when reconnecting, an attempt is made to resume the same seat, and only
// When that fails, you start again from scratch.
import { CONEXAO, PROTOCOLO, VERSAO } from "@/config";
import { i18n } from "@/i18n";
import { traduzirMensagemDoServidor } from "@/lib/mensagensDoServidor";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

type Ouvinte = (mensagem: MensagemDoServidor) => void;

export interface EstadoDaSinalizacao {
  conectado: boolean;
  reconectando: boolean;
  desistiu: boolean;
  /**
 * Populated when the other side is not a compatible Vertex server.
 *  Reconnecting doesn't help, so the app stops trying.
 */
  incompativel?: string;
}

/**
 * In production, the client is served by the server itself, so just talk to
 * the origin of the page. At `pnpm dev:client` Vite serves the front-end of another
 * door, and then VITE_SERVIDOR points to where the signage actually is.
 */
function enderecoDoServidor(): string {
  const configurado = import.meta.env.VITE_SERVIDOR;
  if (configurado) return configurado.replace(/^http/, "ws").replace(/\/$/, "");
  const protocolo = location.protocol === "https:" ? "wss" : "ws";
  return `${protocolo}://${location.host}`;
}

/**
 * The same server, by HTTP: is where the chat files go up and down.
 */
export function enderecoHttpDoServidor(): string {
  return enderecoDoServidor().replace(/^ws/, "http");
}

export class ClienteDeSinalizacao {
  /**
 * Read-only audience in test scripts; the app uses enviar().
 */
  socket: WebSocket | null = null;
  private ouvintes = new Set<Ouvinte>();
  private mudancas = new Set<(estado: EstadoDaSinalizacao) => void>();
  private ultimaMensagem = Date.now();
  private vigia: number | null = null;
  private desistir: number | null = null;

  /**
 * Credentials and seat are only saved in memory, for reconnection.
 */
  credenciais: MensagemDoCliente | null = null;
  token: string | null = null;
  /**
 * Opaque token of the seat (room resumption); separate from the access JWT.
 */
  seatToken: string | null = null;
  /**
 * Server mode refresh; access JWT is at `token`.
 */
  refreshToken: string | null = null;
  salaParaRetomar: string | null = null;

  estado: EstadoDaSinalizacao = {
    conectado: false,
    reconectando: false,
    desistiu: false,
  };

  /**
 * Who is on the other side, after the handshake.
 */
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

      // Handshake before anything else: the server just talks
      // after knowing who arrived, and we only trust after knowing where
      // chegamos.
      this.apresentado = false;
      this.enviar({ type: "cliente", protocolo: PROTOCOLO, versao: VERSAO });
      this.medirLatencia();

      if (this.seatToken && this.salaParaRetomar) {
        this.enviar({ type: "retomar", token: this.seatToken });
        return;
      }
      // Published server: first tries the session that survived the reload.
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
      // The beat is answered here: keeps the channel alive by traversing proxies.
      if (mensagem.type === "ping") {
        this.enviar({ type: "pong" });
        return;
      }
      for (const ouvinte of this.ouvintes) ouvinte(mensagem);
    });

    socket.addEventListener("close", () => {
      this.pararDeMedir();
      // Incompatibility cannot be resolved by trying again: just insist
      // would hide the message that explains what to do.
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

  /**
 * Closes for good, saving the reason for the interface to explain.
 */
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
      /*
 * it was already closing
 */
    }
  }

  /**
 * Measures the round trip time to the server. The stamp comes and goes without being
 * played, then it doesn't matter if the clocks of the two machines disagree.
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
    // Weighted averaging: A bad measurement alone cannot make the number jump.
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
