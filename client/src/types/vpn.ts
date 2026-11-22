/**
 * Virtual LAN state that travels with a room. The server only exposes the
 * enabled flag, the capacity and how many people are connected; the credentials
 * arrive separately and only for members allowed to use the network.
 */
export interface RoomVpn {
  ativo: boolean;
  capacidade: number;
  provider?: string;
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
  secret?: string;
}

export type VpnPhase =
  | "off"
  | "unavailable"
  | "installing"
  | "connecting"
  | "connected"
  | "error";
