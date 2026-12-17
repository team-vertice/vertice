// Signaling: WebSocket, beat and seat resumption.
//
// Two rules were born from real bugs and must survive any
// refactoring: (1) WebSocket dropping does NOT drop media connections, which
// remain alive; (2) when reconnecting, an attempt is made to resume the same seat, and only
// when that fails do you start again from scratch.
import { CONNECTION, MIN_VERSION, PROTOCOL, VERSION } from "@/config";
import { versionAtLeast } from "@shared/version.js";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { savedServer } from "@/lib/server-url";
import { i18n } from "@/i18n";
import { translateServerMessage } from "@/lib/serverMessages";
import type { ClientMessage, ServerMessage } from "@/types/signaling";

type Listener = (message: ServerMessage) => void;

export interface SignalingState {
  connected: boolean;
  reconnecting: boolean;
  gaveUp: boolean;
  /**
 * Populated when the other side is not a compatible Vertex server.
 *  Reconnecting doesn't help, so the app stops trying.
 */
  incompatible?: string;
}

/**
 * In production, the client is served by the server itself, so just talk to
 * the page origin. With `pnpm dev:client`, Vite serves the front end from another
 * port, and VITE_SERVIDOR points to where signaling actually is.
 */
function serverAddress(): string {
  // Inside the desktop shell the content view was loaded from the selected
  // server, so the page origin is the source of truth. A stale localStorage
  // entry from an old single-server install must not redirect the connection.
  if (getDesktopBridge()?.shell) {
    const protocol = location.protocol === "https:" ? "wss" : "ws";
    return `${protocol}://${location.host}`;
  }
  const configured = savedServer() ?? import.meta.env.VITE_SERVIDOR;
  if (configured) return configured.replace(/^http/, "ws").replace(/\/$/, "");
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  return `${protocol}://${location.host}`;
}

/**
 * The same server, by HTTP: is where the chat files go up and down.
 */
export function serverHttpAddress(): string {
  return serverAddress().replace(/^ws/, "http");
}

export class SignalingClient {
  /**
 * Read-only audience in test scripts; the app uses send().
 */
  socket: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private stateListeners = new Set<(state: SignalingState) => void>();
  private lastMessageAt = Date.now();
  private watchdog: number | null = null;
  /** Deadline that marks the connection as lost for the recovery screen. */
  private giveUpTimer: number | null = null;
  /** Pending automatic reconnect attempt. */
  private reconnectTimer: number | null = null;
  /** Failed attempts since the last successful connection; drives the backoff. */
  private attempts = 0;

  /**
 * Credentials and seat are only saved in memory, for reconnection.
 */
  credentials: ClientMessage | null = null;
  token: string | null = null;
  /**
 * Opaque token of the seat (room resumption); separate from the access JWT.
 */
  seatToken: string | null = null;
  /**
 * Server mode refresh; access JWT is at `token`.
 */
  refreshToken: string | null = null;
  roomToResume: string | null = null;

  state: SignalingState = {
    connected: false,
    reconnecting: false,
    gaveUp: false,
  };

  /**
 * Who is on the other side, after the handshake.
 */
  server: { protocol: number; version: string } | null = null;
  private presented = false;
  private latencyTimer: number | null = null;
  private latency: number | null = null;
  private onMeasure: ((ms: number | null) => void) | null = null;

  connect(): void {
    // A timer and a manual retry may meet: keep a single socket.
    if (
      this.socket?.readyState === WebSocket.CONNECTING ||
      this.socket?.readyState === WebSocket.OPEN
    )
      return;
    this.cancelPendingReconnect();
    const socket = new WebSocket(serverAddress());
    this.socket = socket;
    this.lastMessageAt = Date.now();

    socket.addEventListener("open", () => {
      if (this.socket !== socket) return;
      this.attempts = 0;
      this.cancelPendingReconnect();
      this.update({ connected: true, reconnecting: false, gaveUp: false });
      if (this.giveUpTimer) clearTimeout(this.giveUpTimer);
      this.giveUpTimer = null;

      // Handshake before anything else: the server only talks
      // after knowing who arrived, and we only trust after knowing where
      // we landed.
      this.presented = false;
      this.send({
        type: "client",
        protocol: PROTOCOL,
        version: VERSION,
        // Additive capabilities. Old servers ignore the field; the new server
        // only pushes the new messages to clients that understand them.
        features: ["themes", "home"],
      });
      this.measureLatency();

      if (this.seatToken && this.roomToResume) {
        this.send({ type: "resume", token: this.seatToken });
        return;
      }
      // Published server: first tries the session that survived the reload.
      if (this.refreshToken) {
        this.send({ type: "renew", refresh: this.refreshToken });
        return;
      }
      if (this.token) {
        this.send({ type: "authenticate", token: this.token });
        return;
      }
      if (this.credentials) {
        this.send(this.credentials);
        if (this.roomToResume)
          this.send({ type: "join-room", code: this.roomToResume });
      }
    });

    socket.addEventListener("message", ({ data }) => {
      if (this.socket !== socket) return;
      this.lastMessageAt = Date.now();
      // The watchdog had warned about the silence, but the socket never
      // dropped: the server was only quiet, so take the warning back.
      if (
        this.state.reconnecting &&
        !this.state.connected &&
        !this.state.gaveUp &&
        !this.state.incompatible
      )
        this.update({ connected: true, reconnecting: false, gaveUp: false });
      let message: ServerMessage;
      try {
        message = JSON.parse(String(data)) as ServerMessage;
      } catch (failure) {
        console.error("Ignored server message:", failure);
        return;
      }
      if (message.type === "vertice") {
        this.server = { protocol: message.protocol, version: message.version };
        const minimum = message.minimumVersion ?? MIN_VERSION;
        this.presented = message.protocol === PROTOCOL;
        if (!this.presented) {
          this.refuse(
            i18n.t("incompatibility.versionMismatch", {
              versaoServidor: message.version,
              protocoloServidor: message.protocol,
              versaoApp: VERSION,
              protocoloApp: PROTOCOL,
            }),
          );
          return;
        }
        if (!versionAtLeast(VERSION, minimum)) {
          this.refuse(
            i18n.t("incompatibility.clientTooOld", {
              versaoApp: VERSION,
              versaoMinima: minimum,
            }),
          );
          return;
        }
      }
      if (message.type === "incompatible") {
        this.refuse(translateServerMessage(message.message));
        return;
      }
      if (message.type === "echo") {
        this.recordLatency(Date.now() - message.t);
        return;
      }
      // The beat is answered here: keeps the channel alive by traversing proxies.
      if (message.type === "ping") {
        this.send({ type: "pong" });
        return;
      }
      for (const listener of this.listeners) listener(message);
    });

    socket.addEventListener("close", () => {
      // An old socket closing after a manual retry must not start a second one.
      if (this.socket !== socket) return;
      this.stopMeasuring();
      // Incompatibility cannot be resolved by trying again: just insisting
      // would hide the message that explains what to do.
      if (this.state.incompatible) return;
      // Once the call was dismantled, keep the recovery screen visible while
      // the slower attempts continue. It disappears by itself on reconnect.
      const gaveUp = this.state.gaveUp;
      this.update({
        connected: false,
        reconnecting: !gaveUp,
        gaveUp,
        incompatible: undefined,
      });
      // Counted from the first failure, not from the last attempt: otherwise
      // every failed retry would postpone the recovery screen forever.
      if (!this.giveUpTimer)
        this.giveUpTimer = window.setTimeout(() => {
          this.giveUpTimer = null;
          if (this.state.connected) return;
          this.update({
            connected: false,
            reconnecting: false,
            gaveUp: true,
            incompatible: undefined,
          });
        }, CONNECTION.giveUpTimeout);

      const wait = Math.min(
        CONNECTION.reconnectDelay * 2 ** this.attempts,
        CONNECTION.maxReconnectDelay,
      );
      this.attempts += 1;
      this.cancelPendingReconnect();
      this.reconnectTimer = window.setTimeout(() => {
        this.reconnectTimer = null;
        this.connect();
      }, wait);
    });

    this.watchdog ??= window.setInterval(() => {
      if (this.socket?.readyState !== WebSocket.OPEN) return;
      const silence = Date.now() - this.lastMessageAt;
      const visible =
        typeof document === "undefined" || document.visibilityState === "visible";
      // A hidden tab has its timers frozen; treating that as server silence
      // would show the loss screen while the app is not even on screen. On
      // return, the visibility handler reconnects or confirms the socket.
      if (!visible) return;
      const warningLimit = visible
        ? Math.min(
            CONNECTION.warningSilence,
            CONNECTION.visibleWarningSilence,
          )
        : CONNECTION.warningSilence;
      if (silence < warningLimit) return;
      if (silence >= CONNECTION.acceptableSilence) {
        console.warn("Server stopped answering; reconnecting.");
        this.update({
          connected: false,
          reconnecting: false,
          gaveUp: true,
          incompatible: undefined,
        });
        this.socket.close();
        return;
      }
      if (this.state.connected) {
        console.warn("Server is quiet; waiting before reconnecting.");
        this.update({
          connected: false,
          reconnecting: true,
          gaveUp: false,
          incompatible: undefined,
        });
      }
    }, CONNECTION.watchdogInterval);
  }

  /**
 * Retry when the app comes back from the background. Unlike `reconnectNow`,
 * it first returns the state to "connecting": the person should not see the
 * "connection lost" screen for a socket that only slept with the app.
 */
  resumeSilently(): void {
    this.cancelPendingReconnect();
    if (this.giveUpTimer) clearTimeout(this.giveUpTimer);
    this.giveUpTimer = null;
    this.attempts = 0;
    const previous = this.socket;
    this.socket = null;
    try {
      previous?.close();
    } catch {
      /* it was already closing */
    }
    this.update({
      connected: false,
      reconnecting: false,
      gaveUp: false,
      incompatible: undefined,
    });
    this.connect();
  }

  /**
 * Immediate retry requested from the recovery screen: forgets the backoff
 * and does not wait for the pending timer.
 */
  reconnectNow(): void {
    this.cancelPendingReconnect();
    if (this.giveUpTimer) clearTimeout(this.giveUpTimer);
    this.giveUpTimer = null;
    this.attempts = 0;
    const previous = this.socket;
    this.socket = null;
    try {
      previous?.close();
    } catch {
      /* it was already closing */
    }
    this.update({
      connected: false,
      reconnecting: true,
      gaveUp: false,
      incompatible: undefined,
    });
    this.connect();
  }

  /**
 * Closes for good, saving the reason for the interface to explain.
 */
  private refuse(reason: string): void {
    console.error("Server refused:", reason);
    this.cancelPendingReconnect();
    if (this.giveUpTimer) clearTimeout(this.giveUpTimer);
    this.giveUpTimer = null;
    this.update({
      connected: false,
      reconnecting: false,
      gaveUp: true,
      incompatible: reason,
    });
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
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
  private measureLatency(): void {
    this.stopMeasuring();
    const measure = () => {
      if (this.socket?.readyState !== WebSocket.OPEN) return;
      this.send({ type: "echo", t: Date.now() });
    };
    measure();
    this.latencyTimer = window.setInterval(
      measure,
      CONNECTION.latencyInterval,
    );
  }

  private stopMeasuring(): void {
    if (this.latencyTimer) clearInterval(this.latencyTimer);
    this.latencyTimer = null;
    this.latency = null;
    this.onMeasure?.(null);
  }

  private recordLatency(roundTrip: number): void {
    // Weighted averaging: a bad measurement alone cannot make the number jump.
    this.latency =
      this.latency === null
        ? roundTrip
        : this.latency * (1 - CONNECTION.latencyWeight) +
          roundTrip * CONNECTION.latencyWeight;
    this.onMeasure?.(Math.round(this.latency));
  }

  onLatency(listener: (ms: number | null) => void): void {
    this.onMeasure = listener;
  }

  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  onMessage(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStateChange(listener: (state: SignalingState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  close(): void {
    this.cancelPendingReconnect();
    if (this.giveUpTimer) clearTimeout(this.giveUpTimer);
    this.giveUpTimer = null;
    this.stopMeasuring();
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  private cancelPendingReconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private update(state: SignalingState): void {
    this.state = state;
    for (const listener of this.stateListeners) listener(state);
  }
}
