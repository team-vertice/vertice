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
  forgetServer,
  saveServer,
  verifyVerticeServer,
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
  start: () => Promise<void>;
  prepareHost: () => Promise<{ roomName: string; port: number }>;
  createHost: (roomName: string, password: string) => Promise<boolean>;
  join: (roomName: string, password: string) => Promise<boolean>;
  disconnect: () => Promise<void>;
  sync: (event: VpnAgentEvent) => void;
}

const CAPACITY = 32;
const TIMEOUT_MS = 120_000;
const START_TIMEOUT_MS = 15_000;
const KEY = STORAGE.localVpn;

let starting: Promise<void> | null = null;
let cancelEvents: (() => void) | null = null;

type Pending = {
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
  connected: boolean;
  /** A host reachability probe is in flight. */
  testing: boolean;
};

let pending: Pending | null = null;

function finishWait() {
  if (!pending) return;
  clearTimeout(pending.timer);
  pending = null;
}

/**
 * Resolves the pending connect only after the agent says the tunnel is up.
 * The first `peers` event is sent before the TAP registration, so resolving on
 * it made the renderer reload and point signaling at the host IP while there
 * was still no route (the reconnection window). A join also probes the host
 * server through the mesh before switching the app to it.
 */
function resolveIfReady() {
  const current = pending;
  if (!current || !current.connected) return;
  if (current.mode === "host") {
    if (!current.ownIp) return;
    useLocalVpn.setState({ phase: "connected", error: null });
    current.resolve({ ownIp: current.ownIp });
    finishWait();
    return;
  }
  if (!current.serverUrl || current.testing) return;
  current.testing = true;
  void verifyVerticeServer(current.serverUrl)
    .then((result) => {
      if (pending !== current) return;
      current.testing = false;
      if (result !== "ok") return; // the next peers/status event retries
      useLocalVpn.setState({
        phase: "connected",
        hostIp: current.hostIp,
        serverUrl: current.serverUrl,
        error: null,
      });
      current.resolve({
        ownIp: current.ownIp ?? undefined,
        hostIp: current.hostIp ?? undefined,
        serverUrl: current.serverUrl ?? undefined,
      });
      finishWait();
    })
    .catch(() => {
      if (pending === current) current.testing = false;
    });
}

/**
 * `fingerprint[-port].nuuvia.vpn`. The port is omitted when it is the classic
 * 8081; otherwise it comes from the host's embedded server port (Steam often
 * owns 8081, so the local server falls back to a free port).
 */
export function parseLocalVpnAddress(value: string): LocalVpnAddress | null {
  const text = String(value ?? "").trim().toLowerCase();
  const match = /^([0-9a-f]{16})(?:-(\d{1,5}))?\.nuuvia\.vpn$/.exec(text);
  if (!match) return null;
  const tag = match[1];
  if (!tag) return null;
  const port = match[2] ? Number(match[2]) : 8081;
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

function readSaved(): LocalVpnSaved | null {
  try {
    const raw = localStorage.getItem(KEY);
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

function saveSaved(saved: LocalVpnSaved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* private mode: reconnects for this session only */
  }
}

function clearSaved() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}

function reloadPage() {
  try {
    window.location.reload();
  } catch {
    /* jsdom/test environment */
  }
}

function subscribe() {
  if (cancelEvents) return;
  const bridge = getVpnBridge();
  if (!bridge?.onStatus) return;
  cancelEvents = bridge.onStatus((event) =>
    useLocalVpn.getState().sync(event),
  );
}

function isHelperError(message: string) {
  return /componente de rede|driver TAP|TAP|helper|administrador|autorização|polkit|UAC/i.test(
    message,
  );
}

async function connect(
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
  subscribe();
  const cleanPassword = String(password ?? "").trim();
  useLocalVpn.setState({
    mode,
    phase: "connecting",
    roomName: address.roomName,
    password: cleanPassword,
    ownIp: null,
    hostIp: null,
    serverUrl: null,
    peers: 0,
    error: null,
  });

  finishWait();
  const result = new Promise<{
    ownIp?: string;
    hostIp?: string;
    serverUrl?: string;
  }>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending = null;
      reject(new Error(i18n.t("vpn.local.errors.timeout")));
    }, timeoutMs);
    pending = {
      resolve,
      reject,
      mode,
      tag: address.tag,
      port: address.port,
      timer,
      ownIp: null,
      hostIp: null,
      serverUrl: null,
      connected: false,
      testing: false,
    };
  });

  // The promise executor above ran synchronously and assigned `pending`.
  const pendingConnection = pending as Pending;
  if (reuse) {
    // The agent process survives a renderer reload, so its room may still be
    // up. Reuse it instead of aborting/rebuilding the TAP (which briefly left
    // the joiner without a route). Seed what the snapshot already knows.
    pendingConnection.ownIp = reuse.ownIp ?? null;
    if (reuse.ownIp) useLocalVpn.setState({ ownIp: reuse.ownIp });
    if (mode === "join") {
      const host = reuse.peers?.find(
        (peer) => peer.tag === address.tag && peer.ip,
      );
      if (host?.ip) {
        pendingConnection.hostIp = host.ip;
        pendingConnection.serverUrl = `http://${host.ip}:${address.port}`;
        useLocalVpn.setState({
          hostIp: host.ip,
          serverUrl: pendingConnection.serverUrl,
        });
      }
    }
    if (reuse.phase === "connected") {
      pendingConnection.connected = true;
      resolveIfReady();
    }
  } else {
    try {
      await bridge.connect({
        roomCode: "LOCAL",
        networkId: address.roomName,
        capacity: CAPACITY,
        secret: password,
        create: mode === "host",
        firewall: firewall(),
      });
    } catch (error) {
      finishWait();
      useLocalVpn.setState({
        phase: "error",
        error: String((error as Error)?.message ?? error),
      });
      return false;
    }
  }

  try {
    const up = await result;
    if (mode === "join" && up.serverUrl) {
      saveServer(up.serverUrl);
      saveSaved({ roomName: address.roomName, password: password });
    }
    useLocalVpn.setState({
      phase: "connected",
      ownIp: up.ownIp ?? useLocalVpn.getState().ownIp,
      hostIp: up.hostIp ?? null,
      serverUrl: up.serverUrl ?? null,
      error: null,
    });
    if (mode === "join" && reload) reloadPage();
    return true;
  } catch (error) {
    finishWait();
    try {
      await bridge.disconnect("LOCAL");
    } catch {
      /* room never started */
    }
    if (mode === "join") forgetServer();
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

  start: () => {
    if (starting) return starting;
    starting = (async () => {
      subscribe();
      const desktop = getDesktopBridge();
      const bridge = getVpnBridge();
      if (!desktop || !bridge) {
        set({ ready: true });
        return;
      }
      const server = await desktop.servidor().catch(() => null);
      // A configured remote server has its own VPN model; only the embedded
      // local server uses this one.
      if (server?.configurado) {
        set({ ready: true });
        return;
      }
      const saved = readSaved();
      if (!saved) {
        set({ ready: true });
        return;
      }
      set({
        mode: "join",
        roomName: saved.roomName,
        password: saved.password,
        phase: "connecting",
        ready: false,
      });
      // A renderer reload keeps the agent alive. If its LOCAL room is still
      // up, reuse it; reconnecting would abort the TAP and may fail with
      // "helper busy" while the old registration is being torn down.
      const status = await bridge.status().catch(() => null);
      const local = status?.rooms?.find((room) => room.room === "LOCAL");
      const reusable =
        local && local.phase !== "stopped" && local.phase !== "error"
          ? local
          : null;
      const ok = await connect("join", saved.roomName, saved.password, {
        reload: false,
        timeoutMs: START_TIMEOUT_MS,
        reuse: reusable,
      });
      if (!ok) forgetServer();
      set({ ready: true });
    })().finally(() => {
      starting = null;
    });
    return starting;
  },

  prepareHost: async () => {
    const bridge = getVpnBridge();
    const desktop = getDesktopBridge();
    if (!bridge || !desktop)
      throw new Error(i18n.t("vpn.local.errors.bridge"));
    const status = await bridge.status();
    if (!status.installed || !status.fingerprint)
      throw new Error(i18n.t("vpn.local.errors.identity"));
    const server = await desktop.servidor();
    if (!server.embutido)
      throw new Error(i18n.t("vpn.local.errors.localOnly"));
    let port;
    try {
      const url = new URL(server.emUso);
      port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
    } catch {
      throw new Error(i18n.t("vpn.local.errors.localOnly"));
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new Error(i18n.t("vpn.local.errors.localOnly"));
    const roomName = `${status.fingerprint}${
      port === 8081 ? "" : `-${port}`
    }.nuuvia.vpn`;
    set({ roomName, error: null });
    return { roomName, port };
  },

  createHost: (roomName, password) =>
    connect("host", roomName, password, { reload: false }),

  join: (roomName, password) =>
    connect("join", roomName, password, { reload: true }),

  disconnect: async () => {
    const mode = get().mode;
    if (pending) {
      pending.reject(new Error(i18n.t("vpn.local.errors.stopped")));
      finishWait();
    }
    const bridge = getVpnBridge();
    try {
      await bridge?.disconnect("LOCAL");
    } catch {
      /* already stopped */
    }
    finishWait();
    clearSaved();
    if (mode === "join") forgetServer();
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
    if (mode === "join") reloadPage();
  },

  sync: (event) => {
    if (event.roomCode !== "LOCAL") return;
    if (event.type === "peers") {
      const peers = event.peers?.length ?? 0;
      set({ ownIp: event.ownIp ?? get().ownIp, peers });
      if (!pending) return;
      if (event.ownIp) pending.ownIp = event.ownIp;
      if (pending.mode === "join") {
        // Record the host, but never resolve here: this event arrives before
        // the TAP is registered. `status connected` releases the wait.
        const host = event.peers?.find(
          (peer) => peer.tag === pending?.tag && peer.ip,
        );
        if (host?.ip) {
          pending.hostIp = host.ip;
          pending.serverUrl = `http://${host.ip}:${pending.port}`;
          set({ hostIp: host.ip, serverUrl: pending.serverUrl });
        }
        resolveIfReady();
        return;
      }
      resolveIfReady();
      return;
    }

    if (event.type === "status") {
      if (event.phase === "connected") {
        if (!pending) {
          set({ phase: "connected", error: null });
          return;
        }
        pending.connected = true;
        if (pending.mode === "host") {
          set({ phase: "connected", error: null });
          resolveIfReady();
        } else {
          // Keep "connecting" until the host server answers through the mesh.
          set({ error: null });
          resolveIfReady();
        }
      } else if (event.phase === "stopped") {
        if (pending) {
          pending.reject(new Error(i18n.t("vpn.local.errors.stopped")));
          finishWait();
        }
        set({ phase: get().error ? "error" : "off" });
      } else if (event.phase) {
        if (pending) pending.connected = false;
        set({ phase: "connecting" });
      }
      return;
    }

    if (event.type === "error") {
      const message =
        event.message ??
        event.error ??
        i18n.t("vpn.local.errors.connect");
      const fatal = !isHelperError(message);
      if (pending) pending.connected = false;
      set({ error: message, ...(fatal ? { phase: "error" as const } : {}) });
      if (pending && fatal) {
        pending.reject(new Error(message));
        finishWait();
      }
    }
  },
}));
