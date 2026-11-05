// Signaling: WebSocket, beat and seat resumption.
//
// Duas regras nasceram de bugs reais e precisam sobreviver a qualquer
// refactoring: (1) WebSocket dropping does NOT drop media connections, which
// they remain alive; (2) when reconnecting, an attempt is made to resume the same seat, and only
// When that fails, you start again from scratch.
import { CONEXAO, PROTOCOLO, VERSAO } from "@/config";
import { servidorSalvo } from "@/lib/server-url";
import { i18n } from "@/i18n";
import { translateServerMessage } from "@/lib/serverMessages";
import { fromWire, toWire } from "@/lib/protocol";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

type Ouvinte = (mensagem: ServerMessage) => void;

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
 * the page origin. With `pnpm dev:client`, Vite serves the front end from another
 * port, and VITE_SERVIDOR points to where signaling actually is.
 */
function enderecoDoServidor(): string {
  const configurado = servidorSalvo() ?? import.meta.env.VITE_SERVIDOR;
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
  /** Deadline that marks the connection as lost for the recovery screen. */
  private desistir: number | null = null;
  /** Pending automatic reconnect attempt. */
  private reconexao: number | null = null;
  /** Failed attempts since the last successful connection; drives the backoff. */
  private tentativas = 0;

  /**
 * Credentials and seat are only saved in memory, for reconnection.
 */
  credenciais: ClientMessage | null = null;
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
  /** The server accepted `?wire=en` and speaks English. */
  private wireEnglish = false;
  private relogioDaLatencia: number | null = null;
  private latencia: number | null = null;
  private aoMedir: ((ms: number | null) => void) | null = null;

  conectar(): void {
    // A timer and a manual retry may meet: keep a single socket.
    if (
      this.socket?.readyState === WebSocket.CONNECTING ||
      this.socket?.readyState === WebSocket.OPEN
    )
      return;
    this.cancelarReconexaoPendente();
    const socket = new WebSocket(`${enderecoDoServidor()}?wire=en`);
    this.socket = socket;
    this.ultimaMensagem = Date.now();

    socket.addEventListener("open", () => {
      if (this.socket !== socket) return;
      this.tentativas = 0;
      this.cancelarReconexaoPendente();
      this.atualizar({ conectado: true, reconectando: false, desistiu: false });
      if (this.desistir) clearTimeout(this.desistir);
      this.desistir = null;

      // Handshake before anything else: the server just talks
      // after knowing who arrived, and we only trust after knowing where
      // chegamos.
      this.apresentado = false;
      this.enviar({ type: "cliente", protocolo: PROTOCOLO, versao: VERSAO, wire: "en" });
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
      if (this.socket !== socket) return;
      this.ultimaMensagem = Date.now();
      // The watchdog had warned about the silence, but the socket never
      // dropped: the server was only quiet, so take the warning back.
      if (
        this.estado.reconectando &&
        !this.estado.conectado &&
        !this.estado.desistiu &&
        !this.estado.incompativel
      )
        this.atualizar({ conectado: true, reconectando: false, desistiu: false });
      let message: ServerMessage;
      try {
        const raw = JSON.parse(String(data)) as ServerMessage & { wire?: string };
        if (raw.type === "vertice" && raw.wire === "en") this.wireEnglish = true;
        message = this.wireEnglish ? fromWire<ServerMessage>(raw) : raw;
      } catch (failure) {
        console.error("Ignored server message:", failure);
        return;
      }
      if (message.type === "vertice") {
        this.servidor = { protocolo: message.protocolo, versao: message.versao };
        this.apresentado = message.protocolo === PROTOCOLO;
        if (!this.apresentado) {
          this.recusar(
            i18n.t("incompatibility.versionMismatch", {
              versaoServidor: message.versao,
              protocoloServidor: message.protocolo,
              versaoApp: VERSAO,
              protocoloApp: PROTOCOLO,
            }),
          );
          return;
        }
      }
      if (message.type === "incompativel") {
        this.recusar(translateServerMessage(message.message));
        return;
      }
      if (message.type === "eco") {
        this.registrarLatencia(Date.now() - message.t);
        return;
      }
      // The beat is answered here: keeps the channel alive by traversing proxies.
      if (message.type === "ping") {
        this.enviar({ type: "pong" });
        return;
      }
      for (const listener of this.ouvintes) listener(message);
    });

    socket.addEventListener("close", () => {
      // An old socket closing after a manual retry must not start a second one.
      if (this.socket !== socket) return;
      this.pararDeMedir();
      // Incompatibility cannot be resolved by trying again: just insist
      // would hide the message that explains what to do.
      if (this.estado.incompativel) return;
      // Once the call was dismantled, keep the recovery screen visible while
      // the slower attempts continue. It disappears by itself on reconnect.
      const desistiu = this.estado.desistiu;
      this.atualizar({
        conectado: false,
        reconectando: !desistiu,
        desistiu,
        incompativel: undefined,
      });
      // Counted from the first failure, not from the last attempt: otherwise
      // every failed retry would postpone the recovery screen forever.
      if (!this.desistir)
        this.desistir = window.setTimeout(() => {
          this.desistir = null;
          if (this.estado.conectado) return;
          this.atualizar({
            conectado: false,
            reconectando: false,
            desistiu: true,
            incompativel: undefined,
          });
        }, CONEXAO.limiteParaDesistir);

      const espera = Math.min(
        CONEXAO.esperaParaReconectar * 2 ** this.tentativas,
        CONEXAO.esperaMaximaParaReconectar,
      );
      this.tentativas += 1;
      this.cancelarReconexaoPendente();
      this.reconexao = window.setTimeout(() => {
        this.reconexao = null;
        this.conectar();
      }, espera);
    });

    this.vigia ??= window.setInterval(() => {
      if (this.socket?.readyState !== WebSocket.OPEN) return;
      const silencio = Date.now() - this.ultimaMensagem;
      const visivel =
        typeof document === "undefined" || document.visibilityState === "visible";
      // A hidden tab has its timers frozen; treating that as server silence
      // would show the loss screen while the app is not even on screen. On
      // return, the visibility handler reconnects or confirms the socket.
      if (!visivel) return;
      const limiteDeAviso = visivel
        ? Math.min(
            CONEXAO.silencioParaAviso,
            CONEXAO.silencioVisivelParaAviso,
          )
        : CONEXAO.silencioParaAviso;
      if (silencio < limiteDeAviso) return;
      if (silencio >= CONEXAO.silencioAceitavel) {
        console.warn("Server stopped answering; reconnecting.");
        this.atualizar({
          conectado: false,
          reconectando: false,
          desistiu: true,
          incompativel: undefined,
        });
        this.socket.close();
        return;
      }
      if (this.estado.conectado) {
        console.warn("Server is quiet; waiting before reconnecting.");
        this.atualizar({
          conectado: false,
          reconectando: true,
          desistiu: false,
          incompativel: undefined,
        });
      }
    }, CONEXAO.intervaloDoVigia);
  }

  /**
 * Retry when the app comes back from the background. Unlike `reconectarAgora`,
 * it first returns the state to "connecting": the person should not see the
 * "connection lost" screen for a socket that only slept with the app.
 */
  retomarSilencioso(): void {
    this.cancelarReconexaoPendente();
    if (this.desistir) clearTimeout(this.desistir);
    this.desistir = null;
    this.tentativas = 0;
    const anterior = this.socket;
    this.socket = null;
    try {
      anterior?.close();
    } catch {
      /* it was already closing */
    }
    this.atualizar({
      conectado: false,
      reconectando: false,
      desistiu: false,
      incompativel: undefined,
    });
    this.conectar();
  }

  /**
 * Immediate retry requested from the recovery screen: forgets the backoff
 * and does not wait for the pending timer.
 */
  reconectarAgora(): void {
    this.cancelarReconexaoPendente();
    if (this.desistir) clearTimeout(this.desistir);
    this.desistir = null;
    this.tentativas = 0;
    const anterior = this.socket;
    this.socket = null;
    try {
      anterior?.close();
    } catch {
      /* it was already closing */
    }
    this.atualizar({
      conectado: false,
      reconectando: true,
      desistiu: false,
      incompativel: undefined,
    });
    this.conectar();
  }

  /**
 * Closes for good, saving the reason for the interface to explain.
 */
  private recusar(motivo: string): void {
    console.error("Server refused:", motivo);
    this.cancelarReconexaoPendente();
    if (this.desistir) clearTimeout(this.desistir);
    this.desistir = null;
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

  aoMedirLatencia(listener: (ms: number | null) => void): void {
    this.aoMedir = listener;
  }

  enviar(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(toWire(message)));
    return true;
  }

  aoReceber(listener: Ouvinte): () => void {
    this.ouvintes.add(listener);
    return () => this.ouvintes.delete(listener);
  }

  aoMudarEstado(listener: (estado: EstadoDaSinalizacao) => void): () => void {
    this.mudancas.add(listener);
    return () => this.mudancas.delete(listener);
  }

  fechar(): void {
    this.cancelarReconexaoPendente();
    if (this.desistir) clearTimeout(this.desistir);
    this.desistir = null;
    this.pararDeMedir();
    if (this.vigia) clearInterval(this.vigia);
    this.vigia = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  private cancelarReconexaoPendente(): void {
    if (this.reconexao) clearTimeout(this.reconexao);
    this.reconexao = null;
  }

  private atualizar(state: EstadoDaSinalizacao): void {
    this.estado = state;
    for (const listener of this.mudancas) listener(state);
  }
}
