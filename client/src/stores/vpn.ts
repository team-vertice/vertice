import { create } from "zustand";
import { STORAGE } from "@/config";
import {
  getDesktopBridge,
  getVpnBridge,
  type VpnAgentEvent,
  type VpnBridge,
} from "@/lib/desktop/bridge";
import type {
  RoomVpn,
  VpnCredentials,
  VpnPhase,
  VpnSecretMode,
} from "@/types/vpn";

interface VpnState {
  code: string | null;
  networkId: string | null;
  capacity: number;
  connected: number;
  secretMode: VpnSecretMode | null;
  credentials: VpnCredentials | null;
  phase: VpnPhase;
  error: string | null;
  /** This computer's address inside the room VPN. */
  ownIp: string | null;
  /** Agent peer tags mapped to mesh addresses. */
  peerIps: Record<string, string>;
  /** Agent peer tags mapped to the measured round-trip time. */
  peerPings: Record<string, number>;
  /**
   * Global firewall policy for every room on this computer. Canonical string
   * understood by the agent: "all", "games", "block" or
   * "custom:tcp:25565,udp:19132-19133,icmp".
   */
  firewall: string;
  setFirewall: (profile: string) => void;
  receiveCredentials: (
    credentials: VpnCredentials,
    roomPassword?: string,
  ) => void;
  updateState: (state: RoomVpn & { code: string }) => void;
  clear: () => void;
}

let cancelEvents: (() => void) | null = null;
let signedBridge: VpnBridge | null = null;
// Two network id changes in a row are a configuration error (replicas with
// different keys), not a rotation: reconnecting would only flap.
let lastNetworkChange = 0;
const NETWORK_CHANGE_WINDOW = 8000;

function phaseFromEvent(event: VpnAgentEvent): VpnPhase {
  if (event.phase === "connected") return "connected";
  if (event.phase === "error") return "error";
  if (event.phase === "stopped") return "off";
  return "connecting";
}

function reportState(
  roomCode: string,
  connected: boolean,
  ip?: string | null,
): void {
  void import("@/lib/runtime")
    .then(({ reportNetworkConnection }) =>
      reportNetworkConnection(roomCode, connected, ip ?? undefined),
    )
    .catch(() => undefined);
}

function savedFirewall(): string {
  try {
    return localStorage.getItem(STORAGE.vpnFirewall) ?? "all";
  } catch {
    return "all";
  }
}

const empty = {
  code: null,
  networkId: null,
  capacity: 0,
  connected: 0,
  secretMode: null,
  credentials: null,
  phase: "off" as VpnPhase,
  error: null,
  ownIp: null,
  peerIps: {} as Record<string, string>,
  peerPings: {} as Record<string, number>,
};

/**
 * Generic VPN state. The renderer never talks to Nuuvia directly: it hands the
 * credentials to the desktop bridge (the future agent adapter) and only knows
 * phases. The browser has no bridge and stays "unavailable".
 */
export const useVpn = create<VpnState>((set, get) => ({
  ...empty,
  firewall: savedFirewall(),

  setFirewall: (profile) => {
    const cleaned = profile.trim();
    if (!cleaned) return;
    set({ firewall: cleaned });
    try {
      localStorage.setItem(STORAGE.vpnFirewall, cleaned);
    } catch {
      /* private mode: the setting still applies for this session */
    }
    // The setting is device-wide: the main process stores it once and
    // broadcasts it to every server view, so changing servers keeps the same
    // firewall policy.
    void getDesktopBridge()
      ?.salvarPreferencias?.({ vpnFirewall: cleaned })
      .catch(() => undefined);
    const bridge = getVpnBridge();
    // No room connected: the profile travels with the next `connect`. With a
    // live tunnel, the agent applies it to every active room immediately.
    if (get().code && bridge?.setFirewall)
      void bridge.setFirewall(cleaned).catch(() => undefined);
  },

  receiveCredentials: (credentials, roomPassword) => {
    const bridge = getVpnBridge();
    set({
      code: credentials.code,
      networkId: credentials.networkId,
      capacity: credentials.capacity,
      secretMode: credentials.secretMode,
      credentials,
      phase: bridge ? "connecting" : "unavailable",
      error: bridge ? null : "vpn.unavailable",
      ownIp: null,
      peerIps: {},
      peerPings: {},
    });
    if (!bridge) return;
    if (bridge.onStatus && signedBridge !== bridge) {
      cancelEvents?.();
      signedBridge = bridge;
      cancelEvents =
        bridge.onStatus((event) => {
          const current = get().code;
          // After leaving, late events from the old tunnel must not revive the
          // badge or report a connection that was already dropped.
          if (event.roomCode && !current) return;
          if (event.roomCode && current && event.roomCode !== current) return;

          if (event.type === "peers") {
            const map: Record<string, string> = {};
            for (const peer of event.peers ?? [])
              if (peer.tag && peer.ip) map[peer.tag] = peer.ip;
            set({
              ownIp: event.ownIp ?? get().ownIp,
              peerIps: map,
            });
            // The address may arrive just after `connected`; report it again
            // so the other clients can show it in the badge popover.
            if (event.ownIp && get().phase === "connected" && event.roomCode)
              reportState(event.roomCode, true, event.ownIp);
            return;
          }
          if (event.type === "ping") {
            if (event.tag)
              set((previous) => ({
                peerPings: {
                  ...previous.peerPings,
                  [event.tag!]: event.ms ?? 0,
                },
              }));
            return;
          }
          if (event.type === "peer") return;

          // Only status and error own the phase. Otherwise a ping would flip a
          // connected tunnel back to "connecting" (and the spinner never ends).
          if (
            event.type &&
            event.type !== "status" &&
            event.type !== "error"
          )
            return;
          const phase =
            event.type === "error"
              ? "error"
              : event.phase
                ? phaseFromEvent(event)
                : null;
          const message = event.message ?? event.error;
          if (phase || message)
            set((previous) => ({
              ...previous,
              ...(phase ? { phase } : {}),
              ...(message ? { error: message } : {}),
            }));
          if (
            event.roomCode &&
            (event.phase === "connected" ||
              event.phase === "stopped" ||
              event.phase === "error")
          )
            reportState(
              event.roomCode,
              event.phase === "connected",
              get().ownIp,
            );
        }) ?? null;
    }
    const secret =
      credentials.secretMode === "internal"
        ? credentials.secret
        : roomPassword;
    if (!secret) {
      set({ phase: "error", error: "vpn.passwordMissing" });
      return;
    }
    void bridge
      .connect({
        roomCode: credentials.code,
        networkId: credentials.networkId,
        capacity: credentials.capacity,
        firewall: get().firewall,
        ...(credentials.server ? { server: credentials.server } : {}),
        ...(credentials.serverUdp ? { serverUdp: credentials.serverUdp } : {}),
        ...(credentials.subnet ? { subnet: credentials.subnet } : {}),
        ...(credentials.secretMode === "internal"
          ? { secret }
          : { password: secret }),
      })
      .then((result) => {
        if (result?.ok === false)
          set({ phase: "error", error: result.error ?? "vpn.error" });
      })
      .catch((error: unknown) =>
        set({ phase: "error", error: String(error) }),
      );
  },

  updateState: (state) => {
    if (!state.enabled) {
      const current = get().code;
      // The server broadcasts the inactive state to the whole room, and each
      // `room:network:status` report makes it broadcast again. Reporting `false`
      // for an already-off tunnel fed an infinite loop (thousands of
      // disconnects per second). Only close/report a tunnel that was actually
      // up or starting.
      const previousPhase = get().phase;
      const hadTunnel =
        previousPhase === "connecting" ||
        previousPhase === "connected" ||
        previousPhase === "error";
      if (current && hadTunnel) {
        void getVpnBridge()?.disconnect(current);
        reportState(current, false);
      }
      set({
        ...empty,
        code: state.code,
        capacity: state.capacity,
        networkId: state.networkId ?? null,
      });
      return;
    }
    const newNetwork = state.networkId ?? null;
    set((previous) => {
      // The server key changed: the relay room changed with it. A tunnel still
      // open belongs to the previous room and will never meet the new peers, so
      // drop it and ask for fresh credentials instead of pretending to be
      // connected.
      const changed =
        Boolean(previous.networkId && newNetwork) &&
        previous.networkId !== newNetwork;
      const connected =
        previous.phase === "connected" || previous.phase === "connecting";
      if (changed && connected) {
        const now = Date.now();
        if (now - lastNetworkChange < NETWORK_CHANGE_WINDOW) {
          return {
            ...previous,
            code: state.code,
            networkId: newNetwork,
            capacity: state.capacity,
            connected: state.connected ?? previous.connected,
            credentials: null,
            phase: "error",
            error: "vpn.networkFlapping",
            ownIp: null,
            peerIps: {},
            peerPings: {},
          };
        }
        lastNetworkChange = now;
        const roomCode = previous.code ?? state.code;
        void (async () => {
          try {
            await getVpnBridge()?.disconnect(roomCode);
          } catch {
            /* the old tunnel may already be gone */
          }
          try {
            const { joinRoomNetwork } = await import("@/lib/runtime");
            joinRoomNetwork(state.code);
          } catch {
            /* the next state update/reconnect will try again */
          }
        })();
        return {
          ...previous,
          code: state.code,
          networkId: newNetwork,
          capacity: state.capacity,
          connected: state.connected ?? previous.connected,
          credentials: null,
          phase: "connecting",
          error: null,
          ownIp: null,
          peerIps: {},
          peerPings: {},
        };
      }
      return {
        ...previous,
        code: state.code,
        networkId: newNetwork ?? previous.networkId,
        capacity: state.capacity,
        connected: state.connected ?? previous.connected,
      };
    });
  },

  clear: () => {
    lastNetworkChange = 0;
    const previous = useVpn.getState();
    if (previous.code) {
      void getVpnBridge()?.disconnect(previous.code);
      reportState(previous.code, false);
    }
    set({ ...empty });
  },
}));

/**
 * Mesh ping for one address, matched through the agent's peer tags. The local
 * address has no peer entry, so it resolves to null ("no measurement").
 */
export function usePingForIp(ip?: string | null): number | null {
  return useVpn((state) => {
    if (!ip) return null;
    for (const [tag, address] of Object.entries(state.peerIps))
      if (address === ip) return state.peerPings[tag] ?? null;
    return null;
  });
}
