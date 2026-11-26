// Call status the screen shows. What changes in audio frequency stays
// outside of here, in lib/ — the store only stores what causes rendering.
import { create } from "zustand";
import { STORAGE } from "@/config";
import type { Profile } from "@/types/roles";
import type { Participant } from "@/types/domain";
import { isPresenceStatus, type PresenceStatus } from "@/types/presence";
import type { Room, RoomSummary } from "@/types/signaling-internal";
import type { RoomVpn } from "@/types/vpn";

export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "offline";

interface CallState {
  myId: string | null;
  name: string;
  account: boolean;
  authenticated: boolean;
  /**
 * "local" = accounts in memory; "server" = JWT, Google and roles.
 */
  mode: "local" | "server";
  /**
   * Room LAN is only offered by a deployed server (accounts module). The local
   * desktop mode has no persistent identity, so the feature stays hidden.
   */
  vpnAvailable: boolean;
  profile: Profile | null;
  google: boolean;
  googleClientId: string | null;
  guests: boolean;
  minimumPasswordLength: number;
  sessionExpired: string | null;
  connection: ConnectionStatus;
  rooms: RoomSummary[];
  room: Room | null;
  /**
 * Open text room: read/write channel, without joining the call.
 */
  textRoom: Room | null;
  participants: Participant[];
  authenticationError: string | null;
  /**
 * Entering remembered name: input modal waits instead of blinking.
 */
  enteringAlone: boolean;
  /**
 * Room that asked for a password, waiting for what the person will type.
 */
  roomAskingPassword: { code: string; wrongAttempt: boolean; text?: boolean } | null;
  /**
 * Incompatible server: reconnecting is no use, just changing the address.
 */
  incompatibility: string | null;
  /**
 * Round trip time to the server, in milliseconds.
 */
  latency: number | null;
  /** Own status shown in the footer and sent to the server. */
  status: PresenceStatus;
  /** Server-side mute/deafen imposed on this account by a moderator. */
  serverMuted: boolean;
  serverDeafened: boolean;

  setStatus: (status: PresenceStatus) => void;
  setServerModeration: (change: {
    muted?: boolean;
    deafened?: boolean;
  }) => void;
  setSession: (id: string, name: string, account: boolean, profile?: Profile | null) => void;
  setAuthConfig: (config: {
    mode: "local" | "server";
    vpn?: boolean;
    google: boolean;
    googleClientId?: string;
    guests: boolean;
    minimumPasswordLength: number;
  }) => void;
  setProfile: (profile: Profile) => void;
  setSessionExpired: (message: string | null) => void;
  clearSession: () => void;
  setConnection: (connection: ConnectionStatus) => void;
  setRooms: (rooms: RoomSummary[]) => void;
  setRoom: (room: Room | null) => void;
  updateRoomNetwork: (code: string, vpn: RoomVpn) => void;
  setTextRoom: (room: Room | null) => void;
  syncParticipants: (participants: Participant[]) => void;
  updateParticipant: (id: string, change: Partial<Participant>) => void;
  removeParticipant: (id: string) => void;
  setAuthenticationError: (message: string | null) => void;
  requestRoomPassword: (code: string, wrongAttempt: boolean, text?: boolean) => void;
  closePasswordPrompt: () => void;
  setIncompatibility: (reason: string | null) => void;
  setLatency: (ms: number | null) => void;
}

export const useCall = create<CallState>((set) => ({
  myId: null,
  name: "",
  account: false,
  authenticated: false,
  mode: "local",
  vpnAvailable: false,
  profile: null,
  google: false,
  googleClientId: null,
  guests: true,
  minimumPasswordLength: 4,
  sessionExpired: null,
  connection: "connecting",
  rooms: [],
  room: null,
  textRoom: null,
  participants: [],
  authenticationError: null,
  enteringAlone: false,
  roomAskingPassword: null,
  incompatibility: null,
  latency: null,
  status: (() => {
    const value = localStorage.getItem(STORAGE.status);
    const legacy = ({ disponivel: "online", ausente: "away", ocupado: "busy", invisivel: "invisible" } as const)[value as string];
    return isPresenceStatus(value) ? value : (legacy ?? "online");
  })(),
  serverMuted: false,
  serverDeafened: false,

  setStatus: (status) => {
    localStorage.setItem(STORAGE.status, status);
    set({ status });
  },
  setServerModeration: (change) =>
    set((state) => ({
      serverMuted: change.muted ?? state.serverMuted,
      serverDeafened: change.deafened ?? state.serverDeafened,
    })),
  setSession: (myId, name, account, profile) =>
    set((state) => ({
      myId,
      name,
      account,
      authenticated: true,
      authenticationError: null,
      enteringAlone: false,
      sessionExpired: null,
      ...(profile === undefined ? { profile: null } : { profile }),
    })),
  setAuthConfig: ({
    mode,
    vpn,
    google,
    googleClientId,
    guests,
    minimumPasswordLength,
  }) =>
    set({
      mode,
      vpnAvailable: Boolean(vpn),
      google,
      googleClientId: googleClientId ?? null,
      guests,
      minimumPasswordLength,
    }),
  setProfile: (profile) =>
    set((state) => ({
      profile,
      // The name the interface uses (`@`, "my message") is the display name, and
      // it may have changed now: the new profile is the source of truth.
      ...(profile?.id
        ? { name: profile.displayName ?? profile.userName }
        : { name: state.name }),
    })),
  setSessionExpired: (sessionExpired) =>
    set({ sessionExpired, authenticated: false, profile: null, enteringAlone: false }),
  clearSession: () =>
    set({
      myId: null,
      name: "",
      account: false,
      authenticated: false,
      profile: null,
      room: null,
      textRoom: null,
      participants: [],
      roomAskingPassword: null,
      enteringAlone: false,
      serverMuted: false,
      serverDeafened: false,
    }),
  setConnection: (connection) => set({ connection }),
  setRooms: (rooms) => set({ rooms }),
  setRoom: (room) => set({ room }),
  // The server broadcasts `room:network:state` on every VPN connect/disconnect;
  // the open room and the sidebar entry must follow it immediately instead of
  // waiting for the next room snapshot.
  updateRoomNetwork: (code, vpn) =>
    set((state) => ({
      room:
        state.room?.code === code
          ? { ...state.room, vpn: { ...state.room.vpn, ...vpn } }
          : state.room,
      rooms: state.rooms.map((item) =>
        item.code === code ? { ...item, vpn: { ...item.vpn, ...vpn } } : item,
      ),
    })),
  setTextRoom: (textRoom) => set({ textRoom }),
  syncParticipants: (participants) => set({ participants }),
  updateParticipant: (id, change) =>
    set((state) => ({
      participants: state.participants.map((item) =>
        item.id === id ? { ...item, ...change } : item,
      ),
    })),
  removeParticipant: (id) =>
    set((state) => ({
      participants: state.participants.filter((item) => item.id !== id),
    })),
  setAuthenticationError: (authenticationError) =>
    set({ authenticationError, enteringAlone: false }),
  requestRoomPassword: (code, wrongAttempt, text = false) =>
    set({ roomAskingPassword: { code, wrongAttempt, text } }),
  closePasswordPrompt: () => set({ roomAskingPassword: null }),
  setIncompatibility: (incompatibility) => set({ incompatibility }),
  setLatency: (latency) => set({ latency }),
}));
