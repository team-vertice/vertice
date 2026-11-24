import { create } from "zustand";
import { STORAGE } from "@/config";
import {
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
  conectados: number;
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
  definirFirewall: (profile: string) => void;
  receberCredenciais: (
    credentials: VpnCredentials,
    senhaDaSala?: string,
  ) => void;
  atualizarEstado: (estado: RoomVpn & { code: string }) => void;
  limpar: () => void;
}

let cancelarEventos: (() => void) | null = null;
let ponteAssinada: VpnBridge | null = null;
// Two network id changes in a row are a configuration error (replicas with
// different keys), not a rotation: keep reconnecting would only flap.
let ultimaTrocaDeRede = 0;
const JANELA_DE_TROCA = 8000;

function faseDoEvento(evento: VpnAgentEvent): VpnPhase {
  if (evento.phase === "connected") return "connected";
  if (evento.phase === "error") return "error";
  if (evento.phase === "stopped") return "off";
  return "connecting";
}

function relatarEstado(
  roomCode: string,
  conectado: boolean,
  ip?: string | null,
): void {
  void import("@/lib/runtime")
    .then(({ reportarConexaoDaRede }) =>
      reportarConexaoDaRede(roomCode, conectado, ip ?? undefined),
    )
    .catch(() => undefined);
}

function firewallSalvo(): string {
  try {
    return localStorage.getItem(STORAGE.vpnFirewall) ?? "all";
  } catch {
    return "all";
  }
}

const vazio = {
  code: null,
  networkId: null,
  capacity: 0,
  conectados: 0,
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
  ...vazio,
  firewall: firewallSalvo(),

  definirFirewall: (profile) => {
    const limpo = profile.trim();
    if (!limpo) return;
    set({ firewall: limpo });
    try {
      localStorage.setItem(STORAGE.vpnFirewall, limpo);
    } catch {
      /* private mode: the setting still applies for this session */
    }
    const bridge = getVpnBridge();
    // No room connected: the profile travels with the next `connect`. With a
    // live tunnel, the agent applies it to every active room immediately.
    if (get().code && bridge?.setFirewall)
      void bridge.setFirewall(limpo).catch(() => undefined);
  },

  receberCredenciais: (credentials, senhaDaSala) => {
    const bridge = getVpnBridge();
    set({
      code: credentials.code,
      networkId: credentials.networkId,
      capacity: credentials.capacidade,
      secretMode: credentials.secretMode,
      credentials,
      phase: bridge ? "connecting" : "unavailable",
      error: bridge ? null : "vpn.unavailable",
      ownIp: null,
      peerIps: {},
      peerPings: {},
    });
    if (!bridge) return;
    if (bridge.onStatus && ponteAssinada !== bridge) {
      cancelarEventos?.();
      ponteAssinada = bridge;
      cancelarEventos =
        bridge.onStatus((evento) => {
          const atual = get().code;
          // After leaving, late events from the old tunnel must not revive the
          // badge or report a connection that was already dropped.
          if (evento.roomCode && !atual) return;
          if (evento.roomCode && atual && evento.roomCode !== atual) return;

          if (evento.type === "peers") {
            const mapa: Record<string, string> = {};
            for (const peer of evento.peers ?? [])
              if (peer.tag && peer.ip) mapa[peer.tag] = peer.ip;
            set({
              ownIp: evento.ownIp ?? get().ownIp,
              peerIps: mapa,
            });
            // The address may arrive just after `connected`; report it again
            // so the other clients can show it in the badge popover.
            if (evento.ownIp && get().phase === "connected" && evento.roomCode)
              relatarEstado(evento.roomCode, true, evento.ownIp);
            return;
          }
          if (evento.type === "ping") {
            if (evento.tag)
              set((anterior) => ({
                peerPings: {
                  ...anterior.peerPings,
                  [evento.tag!]: evento.ms ?? 0,
                },
              }));
            return;
          }
          if (evento.type === "peer") return;

          // Only status and error own the phase. Otherwise a ping would flip a
          // connected tunnel back to "connecting" (and the spinner never ends).
          if (
            evento.type &&
            evento.type !== "status" &&
            evento.type !== "error"
          )
            return;
          const fase =
            evento.type === "error"
              ? "error"
              : evento.phase
                ? faseDoEvento(evento)
                : null;
          const mensagem = evento.message ?? evento.error;
          if (fase || mensagem)
            set((anterior) => ({
              ...anterior,
              ...(fase ? { phase: fase } : {}),
              ...(mensagem ? { error: mensagem } : {}),
            }));
          if (
            evento.roomCode &&
            (evento.phase === "connected" ||
              evento.phase === "stopped" ||
              evento.phase === "error")
          )
            relatarEstado(
              evento.roomCode,
              evento.phase === "connected",
              get().ownIp,
            );
        }) ?? null;
    }
    const secret =
      credentials.secretMode === "internal"
        ? credentials.secret
        : senhaDaSala;
    if (!secret) {
      set({ phase: "error", error: "vpn.passwordMissing" });
      return;
    }
    void bridge
      .connect({
        roomCode: credentials.code,
        networkId: credentials.networkId,
        capacity: credentials.capacidade,
        firewall: get().firewall,
        ...(credentials.server ? { server: credentials.server } : {}),
        ...(credentials.serverUdp ? { serverUdp: credentials.serverUdp } : {}),
        ...(credentials.subnet ? { subnet: credentials.subnet } : {}),
        ...(credentials.secretMode === "internal"
          ? { secret }
          : { password: secret }),
      })
      .then((resultado) => {
        if (resultado?.ok === false)
          set({ phase: "error", error: resultado.error ?? "vpn.error" });
      })
      .catch((error: unknown) =>
        set({ phase: "error", error: String(error) }),
      );
  },

  atualizarEstado: (estado) => {
    if (!estado.ativo) {
      const atual = get().code;
      // The server broadcasts the inactive state to the whole room, and each
      // `sala:rede:conexao` report makes it broadcast again. Reporting `false`
      // for an already-off tunnel fed an infinite loop (thousands of
      // disconnects per second). Only close/report a tunnel that was actually
      // up or starting.
      const anterior = get().phase;
      const tinhaTunel =
        anterior === "connecting" ||
        anterior === "connected" ||
        anterior === "error";
      if (atual && tinhaTunel) {
        void getVpnBridge()?.disconnect(atual);
        relatarEstado(atual, false);
      }
      set({
        ...vazio,
        code: estado.code,
        capacity: estado.capacidade,
        networkId: estado.networkId ?? null,
      });
      return;
    }
    const novoNetwork = estado.networkId ?? null;
    set((anterior) => {
      // The server key changed: the relay room changed with it. A tunnel still
      // open belongs to the previous room and will never meet the new peers, so
      // drop it and ask for fresh credentials instead of pretending to be
      // connected.
      const trocou =
        Boolean(anterior.networkId && novoNetwork) &&
        anterior.networkId !== novoNetwork;
      const conectado =
        anterior.phase === "connected" || anterior.phase === "connecting";
      if (trocou && conectado) {
        const agora = Date.now();
        if (agora - ultimaTrocaDeRede < JANELA_DE_TROCA) {
          return {
            ...anterior,
            code: estado.code,
            networkId: novoNetwork,
            capacity: estado.capacidade,
            conectados: estado.conectados ?? anterior.conectados,
            credentials: null,
            phase: "error",
            error: "vpn.networkFlapping",
            ownIp: null,
            peerIps: {},
            peerPings: {},
          };
        }
        ultimaTrocaDeRede = agora;
        const sala = anterior.code ?? estado.code;
        void (async () => {
          try {
            await getVpnBridge()?.disconnect(sala);
          } catch {
            /* the old tunnel may already be gone */
          }
          try {
            const { entrarNaRedeDaSala } = await import("@/lib/runtime");
            entrarNaRedeDaSala(estado.code);
          } catch {
            /* the next state update/reconnect will try again */
          }
        })();
        return {
          ...anterior,
          code: estado.code,
          networkId: novoNetwork,
          capacity: estado.capacidade,
          conectados: estado.conectados ?? anterior.conectados,
          credentials: null,
          phase: "connecting",
          error: null,
          ownIp: null,
          peerIps: {},
          peerPings: {},
        };
      }
      return {
        ...anterior,
        code: estado.code,
        networkId: novoNetwork ?? anterior.networkId,
        capacity: estado.capacidade,
        conectados: estado.conectados ?? anterior.conectados,
      };
    });
  },

  limpar: () => {
    ultimaTrocaDeRede = 0;
    const anterior = useVpn.getState();
    if (anterior.code) {
      void getVpnBridge()?.disconnect(anterior.code);
      relatarEstado(anterior.code, false);
    }
    set({ ...vazio });
  },
}));


/**
 * Mesh ping for one address, matched through the agent's peer tags. The local
 * address has no peer entry, so it resolves to null ("no measurement").
 */
export function usePingDoIp(ip?: string | null): number | null {
  return useVpn((estado) => {
    if (!ip) return null;
    for (const [tag, endereco] of Object.entries(estado.peerIps))
      if (endereco === ip) return estado.peerPings[tag] ?? null;
    return null;
  });
}
