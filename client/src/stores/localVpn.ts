import { create } from "zustand";
import { STORAGE } from "@/config";
import {
  getDesktopBridge,
  getVpnBridge,
  type LocalVpnRoomSnapshot,
  type VpnAgentEvent,
} from "@/lib/desktop/bridge";
import { i18n } from "@/i18n";
import {
  esquecerServidor,
  salvarServidor,
  verificarServidorVertice,
} from "@/lib/server-url";

/**
 * Local (desktop) Nuuvia VPN. The host creates a relay room named after its
 * identity tag and the embedded server port; a joiner enters that name and the
 * app points the signaling client at the host's virtual IP. This is separate
 * from the per-room VPN of a deployed server (`useVpn`).
 */
export type LocalVpnMode = "off" | "host" | "join";
export type LocalVpnPhase =
  | "off"
  | "starting"
  | "connecting"
  | "connected"
  | "error";

export interface LocalVpnSaved {
  roomName: string;
  password: string;
}

export interface LocalVpnAddress {
  roomName: string;
  tag: string;
  port: number;
}

interface LocalVpnState {
  mode: LocalVpnMode;
  phase: LocalVpnPhase;
  roomName: string | null;
  password: string;
  ownIp: string | null;
  hostIp: string | null;
  serverUrl: string | null;
  peers: number;
  error: string | null;
  /** Boot gate: the App only starts signaling after this becomes true. */
  ready: boolean;
  iniciar: () => Promise<void>;
  prepararHost: () => Promise<{ roomName: string; port: number }>;
  criarHost: (roomName: string, password: string) => Promise<boolean>;
  entrar: (roomName: string, password: string) => Promise<boolean>;
  desconectar: () => Promise<void>;
  sincronizar: (event: VpnAgentEvent) => void;
}

const CAPACIDADE = 32;
const TIMEOUT_MS = 120_000;
const TIMEOUT_INICIO_MS = 15_000;
const CHAVE = STORAGE.localVpn;

let iniciando: Promise<void> | null = null;
let cancelarEventos: (() => void) | null = null;

type Espera = {
  resolve: (value: {
    ownIp?: string;
    hostIp?: string;
    serverUrl?: string;
  }) => void;
  reject: (error: Error) => void;
  mode: LocalVpnMode;
  tag: string;
  port: number;
  timer: ReturnType<typeof setTimeout>;
  ownIp: string | null;
  hostIp: string | null;
  serverUrl: string | null;
  /** The agent reported `status connected`: the TAP is registered. */
  conectado: boolean;
  /** A host reachability probe is in flight. */
  testando: boolean;
};

let espera: Espera | null = null;

function encerrarEspera() {
  if (!espera) return;
  clearTimeout(espera.timer);
  espera = null;
}

/**
 * Resolves the pending connect only after the agent says the tunnel is up.
 * The first `peers` event is sent before the TAP registration, so resolving on
 * it made the renderer reload and point signaling at the host IP while there
 * was still no route (the reconnection window). A join also probes the host
 * server through the mesh before switching the app to it.
 */
function resolverSePronto() {
  const atual = espera;
  if (!atual || !atual.conectado) return;
  if (atual.mode === "host") {
    if (!atual.ownIp) return;
    useLocalVpn.setState({ phase: "connected", error: null });
    atual.resolve({ ownIp: atual.ownIp });
    encerrarEspera();
    return;
  }
  if (!atual.serverUrl || atual.testando) return;
  atual.testando = true;
  void verificarServidorVertice(atual.serverUrl)
    .then((resultado) => {
      if (espera !== atual) return;
      atual.testando = false;
      if (resultado !== "ok") return; // the next peers/status event retries
      useLocalVpn.setState({
        phase: "connected",
        hostIp: atual.hostIp,
        serverUrl: atual.serverUrl,
        error: null,
      });
      atual.resolve({
        ownIp: atual.ownIp ?? undefined,
        hostIp: atual.hostIp ?? undefined,
        serverUrl: atual.serverUrl ?? undefined,
      });
      encerrarEspera();
    })
    .catch(() => {
      if (espera === atual) atual.testando = false;
    });
}

/**
 * `fingerprint[-port].nuuvia.vpn`. The port is omitted when it is the classic
 * 8080; otherwise it comes from the host's embedded server port (Steam often
 * owns 8080, so the local server falls back to a free port).
 */
export function parseLocalVpnAddress(value: string): LocalVpnAddress | null {
  const text = String(value ?? "").trim().toLowerCase();
  const match = /^([0-9a-f]{16})(?:-(\d{1,5}))?\.nuuvia\.vpn$/.exec(text);
  if (!match) return null;
  const tag = match[1];
  if (!tag) return null;
  const port = match[2] ? Number(match[2]) : 8080;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { roomName: text, tag, port };
}

function firewall() {
  try {
    return localStorage.getItem(STORAGE.vpnFirewall) ?? "all";
  } catch {
    return "all";
  }
}

function lerSalvo(): LocalVpnSaved | null {
  try {
    const raw = localStorage.getItem(CHAVE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalVpnSaved> | null;
    if (!parsed || typeof parsed.roomName !== "string") return null;
    if (!parseLocalVpnAddress(parsed.roomName)) return null;
    return {
      roomName: parsed.roomName,
      password: typeof parsed.password === "string" ? parsed.password : "",
    };
  } catch {
    return null;
  }
}

function salvarSalvo(saved: LocalVpnSaved) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(saved));
  } catch {
    /* private mode: reconnects for this session only */
  }
}

function limparSalvo() {
  try {
    localStorage.removeItem(CHAVE);
  } catch {
    /* private mode */
  }
}

function recarregar() {
  try {
    window.location.reload();
  } catch {
    /* jsdom/test environment */
  }
}

function assinar() {
  if (cancelarEventos) return;
  const bridge = getVpnBridge();
  if (!bridge?.onStatus) return;
  cancelarEventos = bridge.onStatus((event) =>
    useLocalVpn.getState().sincronizar(event),
  );
}

function erroDeHelper(mensagem: string) {
  return /componente de rede|driver TAP|TAP|helper|administrador|autorização|polkit|UAC/i.test(
    mensagem,
  );
}

async function conectar(
  mode: "host" | "join",
  roomName: string,
  password: string,
  {
    reload,
    timeoutMs = TIMEOUT_MS,
    reuse = null,
  }: {
    reload: boolean;
    timeoutMs?: number;
    /** Live agent room from before a renderer reload: do not reconnect it. */
    reuse?: LocalVpnRoomSnapshot | null;
  },
): Promise<boolean> {
  const bridge = getVpnBridge();
  const address = parseLocalVpnAddress(roomName);
  if (!bridge || !address) {
    useLocalVpn.setState({
      phase: "error",
      error: i18n.t(
        !bridge ? "vpn.local.errors.bridge" : "vpn.local.errors.address",
      ),
    });
    return false;
  }
  assinar();
  const senha = String(password ?? "").trim();
  useLocalVpn.setState({
    mode,
    phase: "connecting",
    roomName: address.roomName,
    password: senha,
    ownIp: null,
    hostIp: null,
    serverUrl: null,
    peers: 0,
    error: null,
  });

  encerrarEspera();
  const resultado = new Promise<{
    ownIp?: string;
    hostIp?: string;
    serverUrl?: string;
  }>((resolve, reject) => {
    const timer = setTimeout(() => {
      espera = null;
      reject(new Error(i18n.t("vpn.local.errors.timeout")));
    }, timeoutMs);
    espera = {
      resolve,
      reject,
      mode,
      tag: address.tag,
      port: address.port,
      timer,
      ownIp: null,
      hostIp: null,
      serverUrl: null,
      conectado: false,
      testando: false,
    };
  });

  // The promise executor above ran synchronously and assigned `espera`.
  const pendente = espera as Espera;
  if (reuse) {
    // The agent process survives a renderer reload, so its room may still be
    // up. Reuse it instead of aborting/rebuilding the TAP (which briefly left
    // the joiner without a route). Seed what the snapshot already knows.
    pendente.ownIp = reuse.ownIp ?? null;
    if (reuse.ownIp) useLocalVpn.setState({ ownIp: reuse.ownIp });
    if (mode === "join") {
      const host = reuse.peers?.find(
        (peer) => peer.tag === address.tag && peer.ip,
      );
      if (host?.ip) {
        pendente.hostIp = host.ip;
        pendente.serverUrl = `http://${host.ip}:${address.port}`;
        useLocalVpn.setState({
          hostIp: host.ip,
          serverUrl: pendente.serverUrl,
        });
      }
    }
    if (reuse.phase === "connected") {
      pendente.conectado = true;
      resolverSePronto();
    }
  } else {
    try {
      await bridge.connect({
        roomCode: "LOCAL",
        networkId: address.roomName,
        capacity: CAPACIDADE,
        secret: senha,
        create: mode === "host",
        firewall: firewall(),
      });
    } catch (error) {
      encerrarEspera();
      useLocalVpn.setState({
        phase: "error",
        error: String((error as Error)?.message ?? error),
      });
      return false;
    }
  }

  try {
    const up = await resultado;
    if (mode === "join" && up.serverUrl) {
      salvarServidor(up.serverUrl);
      salvarSalvo({ roomName: address.roomName, password: senha });
    }
    useLocalVpn.setState({
      phase: "connected",
      ownIp: up.ownIp ?? useLocalVpn.getState().ownIp,
      hostIp: up.hostIp ?? null,
      serverUrl: up.serverUrl ?? null,
      error: null,
    });
    if (mode === "join" && reload) recarregar();
    return true;
  } catch (error) {
    encerrarEspera();
    try {
      await bridge.disconnect("LOCAL");
    } catch {
      /* room never started */
    }
    if (mode === "join") esquecerServidor();
    useLocalVpn.setState({
      phase: "error",
      error: String((error as Error)?.message ?? error),
    });
    return false;
  }
}

export const useLocalVpn = create<LocalVpnState>((set, get) => ({
  mode: "off",
  phase: "off",
  roomName: null,
  password: "",
  ownIp: null,
  hostIp: null,
  serverUrl: null,
  peers: 0,
  error: null,
  ready: false,

  iniciar: () => {
    if (iniciando) return iniciando;
    iniciando = (async () => {
      assinar();
      const desktop = getDesktopBridge();
      const bridge = getVpnBridge();
      if (!desktop || !bridge) {
        set({ ready: true });
        return;
      }
      const servidor = await desktop.servidor().catch(() => null);
      // A configured remote server has its own VPN model; only the embedded
      // local server uses this one.
      if (servidor?.configurado) {
        set({ ready: true });
        return;
      }
      const salvo = lerSalvo();
      if (!salvo) {
        set({ ready: true });
        return;
      }
      set({
        mode: "join",
        roomName: salvo.roomName,
        password: salvo.password,
        phase: "connecting",
        ready: false,
      });
      // A renderer reload keeps the agent alive. If its LOCAL room is still
      // up, reuse it; reconnecting would abort the TAP and may fail with
      // "helper busy" while the old registration is being torn down.
      const status = await bridge.status().catch(() => null);
      const local = status?.rooms?.find((room) => room.room === "LOCAL");
      const reaproveitar =
        local && local.phase !== "stopped" && local.phase !== "error"
          ? local
          : null;
      const ok = await conectar("join", salvo.roomName, salvo.password, {
        reload: false,
        timeoutMs: TIMEOUT_INICIO_MS,
        reuse: reaproveitar,
      });
      if (!ok) esquecerServidor();
      set({ ready: true });
    })().finally(() => {
      iniciando = null;
    });
    return iniciando;
  },

  prepararHost: async () => {
    const bridge = getVpnBridge();
    const desktop = getDesktopBridge();
    if (!bridge || !desktop)
      throw new Error(i18n.t("vpn.local.errors.bridge"));
    const status = await bridge.status();
    if (!status.installed || !status.fingerprint)
      throw new Error(i18n.t("vpn.local.errors.identity"));
    const servidor = await desktop.servidor();
    if (!servidor.embutido)
      throw new Error(i18n.t("vpn.local.errors.localOnly"));
    let port;
    try {
      const url = new URL(servidor.emUso);
      port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
    } catch {
      throw new Error(i18n.t("vpn.local.errors.localOnly"));
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new Error(i18n.t("vpn.local.errors.localOnly"));
    const roomName = `${status.fingerprint}${
      port === 8080 ? "" : `-${port}`
    }.nuuvia.vpn`;
    set({ roomName, error: null });
    return { roomName, port };
  },

  criarHost: (roomName, password) =>
    conectar("host", roomName, password, { reload: false }),

  entrar: (roomName, password) =>
    conectar("join", roomName, password, { reload: true }),

  desconectar: async () => {
    const mode = get().mode;
    if (espera) {
      espera.reject(new Error(i18n.t("vpn.local.errors.stopped")));
      encerrarEspera();
    }
    const bridge = getVpnBridge();
    try {
      await bridge?.disconnect("LOCAL");
    } catch {
      /* already stopped */
    }
    encerrarEspera();
    limparSalvo();
    if (mode === "join") esquecerServidor();
    set({
      mode: "off",
      phase: "off",
      roomName: null,
      password: "",
      ownIp: null,
      hostIp: null,
      serverUrl: null,
      peers: 0,
      error: null,
    });
    if (mode === "join") recarregar();
  },

  sincronizar: (event) => {
    if (event.roomCode !== "LOCAL") return;
    if (event.type === "peers") {
      const peers = event.peers?.length ?? 0;
      set({ ownIp: event.ownIp ?? get().ownIp, peers });
      if (!espera) return;
      if (event.ownIp) espera.ownIp = event.ownIp;
      if (espera.mode === "join") {
        // Record the host, but never resolve here: this event arrives before
        // the TAP is registered. `status connected` releases the wait.
        const host = event.peers?.find(
          (peer) => peer.tag === espera?.tag && peer.ip,
        );
        if (host?.ip) {
          espera.hostIp = host.ip;
          espera.serverUrl = `http://${host.ip}:${espera.port}`;
          set({ hostIp: host.ip, serverUrl: espera.serverUrl });
        }
        resolverSePronto();
        return;
      }
      resolverSePronto();
      return;
    }

    if (event.type === "status") {
      if (event.phase === "connected") {
        if (!espera) {
          set({ phase: "connected", error: null });
          return;
        }
        espera.conectado = true;
        if (espera.mode === "host") {
          set({ phase: "connected", error: null });
          resolverSePronto();
        } else {
          // Keep "connecting" until the host server answers through the mesh.
          set({ error: null });
          resolverSePronto();
        }
      } else if (event.phase === "stopped") {
        if (espera) {
          espera.reject(new Error(i18n.t("vpn.local.errors.stopped")));
          encerrarEspera();
        }
        set({ phase: get().error ? "error" : "off" });
      } else if (event.phase) {
        if (espera) espera.conectado = false;
        set({ phase: "connecting" });
      }
      return;
    }

    if (event.type === "error") {
      const mensagem =
        event.message ??
        event.error ??
        i18n.t("vpn.local.errors.connect");
      const fatal = !erroDeHelper(mensagem);
      if (espera) espera.conectado = false;
      set({ error: mensagem, ...(fatal ? { phase: "error" as const } : {}) });
      if (espera && fatal) {
        espera.reject(new Error(mensagem));
        encerrarEspera();
      }
    }
  },
}));
