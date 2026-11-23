/**
 * Virtual LAN state that travels with a room. The server only exposes the
 * enabled flag, the capacity and how many people are connected; the credentials
 * arrive separately and only for members allowed to use the network.
 */
export interface RoomVpn {
  ativo: boolean;
  capacidade: number;
  provider?: string;
  /**
   * Relay room name (`vertice-<key fingerprint>-<CODE>`). It changes when the
   * server key changes; a client already connected must leave and join again.
   */
  networkId?: string;
  conectados?: number;
}

/** How the desktop agent gets the tunnel key. */
export type VpnSecretMode = "room-password" | "internal";

/**
 * Credentials for this member. `secret` is absent for private rooms: the
 * client already has the room password and passes it to the agent.
 */
export interface VpnCredentials {
  code: string;
  provider: string;
  networkId: string;
  capacidade: number;
  secretMode: VpnSecretMode;
  /** Optional Nuuvia relay URL chosen by the server (VERTICE_VPN_RELAY). */
  server?: string;
  /** Optional relay UDP endpoint, e.g. "relay.exemplo:443" (VERTICE_VPN_UDP). */
  serverUdp?: string;
  /** Optional mesh base, e.g. "10.99.0.0/16" (VERTICE_VPN_SUBNET). */
  subnet?: string;
  secret?: string;
}

export type VpnPhase =
  | "off"
  | "unavailable"
  | "installing"
  | "connecting"
  | "connected"
  | "error";
