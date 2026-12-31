import type { RoomVpn } from "./vpn";

// Signage contracts. Union discriminated against on purpose: failing to treat
// a message becomes a compilation error, and it was exactly there (message
// unexpected, divergent state) that several bugs were born from the previous client.
import type { Language } from "@/i18n/languages";
import type { BotButton, Effect } from "./domain";
import type { RoomPermissionCategory } from "./roles";
import type { VpnCredentials } from "./vpn";
import type { PresenceStatus } from "./presence";
import type {
  Role,
  RoleSummary,
  ServerMember,
  Profile,
  RoomPermission,
  RoomPermissions,
  PermissionValue,
} from "./roles";
import type {
  ChatMessageToServer,
  ChatMessageFromServer,
} from "./chat";

/**
 * Who is in a room, as the sidebar shows.
 */
export interface ListParticipant {
  id: string;
  userName: string;
  displayName?: string;
  accountId?: string | null;
  avatar?: string | null;
  avatarMime?: string | null;
  status?: PresenceStatus;
  account: boolean;
  muted: boolean;
  screenSharing: boolean;
  deafened: boolean;
  camera?: boolean;
  /**
 * Higher role, just for the etiquette; null on local/guest server.
 */
  role?: RoleSummary | null;
  roles?: RoleSummary[];
  owner?: boolean;
  /**
 * It's a bot (server/bots/): it shows the badge BOT.
 */
  bot?: boolean;
  buttons?: BotButton[];
  serverMuted?: boolean;
  serverDeafened?: boolean;
  vpn?: boolean;
  vpnIp?: string | null;
}

export interface AppParticipant {
  id: string;
  name: string;
}

export interface AppSession {
  id: string;
  appId: string;
  hostId: string;
  hostName: string;
  participants: AppParticipant[];
}

/** Entry in the server app catalog: built-in or an approved community package. */
export interface AppCatalogItem {
  id: string;
  name: string;
  description?: string;
  version: string;
  entry: string;
  icon?: string;
  color?: string;
  minPlayers: number;
  maxPlayers: number;
  permissions?: string[];
  source?:
    | "builtin"
    | "server"
    | "community"
    | "official-server"
    | "official-community";
  scope?: "server" | "community";
  ownerName?: string;
  author?: string;
  submittedAt?: number | null;
  approvedAt?: number | null;
  updatedAt?: number | null;
  rating?: { average: number; count: number };
}

export interface RoomSummary {
  code: string;
  roomName: string;
  description: string;
  icon: string;
  /**
 * "text": the chat takes center stage instead of the call.
 */
  kind?: "voice" | "text";
  count: number;
  vpn?: RoomVpn;
  canManageNetwork?: boolean;
  /**
 * Only this is public; the password never leaves the server.
 */
  protected?: boolean;
  /**
 * Empty in rooms with password: only the quantity there is public.
 */
  participants?: ListParticipant[];
  /**
 * Server-resolved for this socket: composer depends on this.
 */
  canChat?: boolean;
  canAttach?: boolean;
  canReadHistory?: boolean;
  canSpeak?: boolean;
  canCamera?: boolean;
  canShareScreen?: boolean;
  canUseEffects?: boolean;
  canUseApps?: boolean;
  canDeleteMessages?: boolean;
  canPin?: boolean;
  /**
 * Room owner, Administrator or `gerenciar_salas`.
 */
  manage?: boolean;
}

export interface Room {
  code: string;
  roomName: string;
  description: string;
  icon: string;
  kind?: "voice" | "text";
  protected?: boolean;
  vpn?: RoomVpn;
  canManageNetwork?: boolean;
  canChat?: boolean;
  canAttach?: boolean;
  canReadHistory?: boolean;
  canSpeak?: boolean;
  canCamera?: boolean;
  canShareScreen?: boolean;
  canUseEffects?: boolean;
  canUseApps?: boolean;
  canDeleteMessages?: boolean;
  canPin?: boolean;
  manage?: boolean;
}

/**
 * Target of the permissions screen: an already registered account.
 */
export interface RoomMember {
  accountId: string;
  userName: string;
  owner: boolean;
}

/**
 * A group of rooms in the sidebar, as you go back and forth across the server.
 */
export interface RoomGroup {
  id: string;
  groupName: string;
  /**
 * Codes in the order they appear; mixes voice rooms and channels.
 */
  rooms: string[];
  /**
 * Group exceptions (same room format). It only comes to those who can
 * organize, and disappears when the group has none.
 */
  permissions?: RoomPermissions;
}

export interface RoomLayout {
  groups: RoomGroup[];
  /**
 * Rooms outside any group ("No Group").
 */
  loose: string[];
}

/**
 * Who sees a channel. It comes ready from the server: `online` is to have a socket
 * open now; `visitante` is the one who entered without an account; `cargo` is just the label.
 */
export interface ChannelPerson {
  /**
 * Absent in the guest, who does not have an account.
 */
  accountId?: string | null;
  /**
 * Account login (or guest name).
 */
  userName: string;
  /**
 * Display name: this is what the list shows and what you type after the `@`.
 */
  displayName?: string;
  owner?: boolean;
  role?: RoleSummary | null;
  online: boolean;
  /** Null when offline; "invisivel" appears in the offline group. */
  status?: PresenceStatus | null;
  guest?: boolean;
  /**
 * It's a bot (server/bots/), not a person: the list shows the badge BOT.
 */
  bot?: boolean;
  avatar?: string | null;
  avatarMime?: string | null;
  roles?: RoleSummary[];
  serverMuted?: boolean;
  serverDeafened?: boolean;
}

/**
 * Command that a bot announced — composer autocomplete uses this.
 */
export interface BotCommand {
  commandName: string;
  description?: string;
}

/**
 * A bot that writes to the channel, with the prefix and what it announces.
 */
export interface BotWithCommands {
  id: string;
  userName: string;
  displayName?: string;
  /**
   * Channel prefix (`!`); `null` = channel without prefix, without autocomplete.
   * The English contract calls it `prefix`.
   */
  prefix?: string | null;
  commands: BotCommand[];
}

export interface RemotePeer {
  id: string;
  userName: string;
  displayName?: string;
  accountId?: string | null;
  avatar?: string | null;
  avatarMime?: string | null;
  status?: PresenceStatus;
  account: boolean;
  muted: boolean;
  screenSharing: boolean;
  deafened?: boolean;
  camera?: boolean;
  role?: RoleSummary | null;
  roles?: RoleSummary[];
  /**
 * It's a bot (server/bots/): it shows the badge BOT.
 */
  bot?: boolean;
  /**
 * Card buttons, announced by the bot at the gateway.
 */
  buttons?: BotButton[];
  serverMuted?: boolean;
  serverDeafened?: boolean;
  vpn?: boolean;
  vpnIp?: string | null;
}

export type WebRTCSignal =
  | { type: "offer"; description: RTCSessionDescriptionInit }
  | { type: "answer"; description: RTCSessionDescriptionInit }
  | { type: "candidate"; candidate: RTCIceCandidateInit };

export type ServerMessage =
  | { type: "session"; id: string; token?: string }
  | { type: "themes:changed" }
  | { type: "home:changed" }
  | { type: "ice-config"; servers: RTCIceServer[] }
  | {
      type: "vertice";
      protocol: number;
      version: string;
      minimumVersion?: string;
    }
  | { type: "echo"; t: number }
  | {
      type: "incompatible";
      message: string;
      protocol: number;
      version: string;
      minimumVersion?: string;
    }
  | { type: "rooms"; rooms: RoomSummary[] }
  | {
      type: "auth-config";
      mode: "local" | "server";
      /** Room LAN is only offered by a deployed server. */
      vpn: boolean;
      registration: "open" | "closed";
      minPassword: number;
      roles: boolean;
      guests: boolean;
      google: boolean;
      googleClientId?: string;
      accessExpiryMs: number;
      refreshExpiryMs: number;
      guestExpiryMs?: number;
      /**
 * Days between username changes; 0 = can always change.
 */
      usernameChangeDays?: number;
    }
  | {
      type: "auth";
      access: string;
      expiresAt: number;
      refresh?: string;
      refreshExpiresAt?: number;
      profile: Profile;
    }
  | { type: "authenticated"; userName: string; account: boolean; profile?: Profile }
  | { type: "auth-error"; message: string }
  | { type: "session-expired"; reason: "expired" | "revoked" | "reuse" }
  | { type: "google:challenge"; challenge: string }
  | { type: "logged-out" }
  | { type: "account:profile"; profile: Profile }
  | {
      type: "account:error";
      message: string;
      errorCode?: string;
      /**
 * Which message failed (`role:*`, `member:*`, `account:*`).
 */
      origin?: string;
    }
  | { type: "role:listed"; roles: Role[]; myMaxRole: number }
  | { type: "role:created" | "role:updated"; role: Role }
  | { type: "role:removed"; id: string }
  | { type: "member:listed"; members: ServerMember[] }
  | { type: "member:updated"; member: ServerMember }
  | { type: "room-created"; code: string; roomName?: string; kind?: "voice" | "text"; protected?: boolean; temporary?: boolean; vpn?: RoomVpn }
  | { type: "password-required"; code: string; wrongAttempt: boolean; text?: boolean }
  | { type: "access-denied"; code: string; message: string }
  | { type: "access-removed"; code: string; message: string }
  | { type: "room-deleted"; code: string; message: string }
  | {
      type: "room:permissions";
      code: string;
      /**
 * Standard rooms (Courtyard, Studio, Balcony) cannot be deleted.
 */
      permanent?: boolean;
      permissions: RoomPermissions;
      /**
 * Is the room inheriting group exceptions? (option separately, reversible)
 */
      inheritsGroup?: boolean;
      /**
 * Group the room is in, with its exceptions; null = no group.
 */
      group?: { id: string; name: string; permissions: RoomPermissions } | null;
      catalog: {
        key: RoomPermission;
        label: string;
        description: string;
        category?: RoomPermissionCategory;
      }[];
      roles: Role[];
      members: RoomMember[];
    }
  | {
      type: "room:group:permissions";
      groupId: string;
      name: string;
      permissions: RoomPermissions;
      catalog: {
        key: RoomPermission;
        label: string;
        description: string;
        category?: RoomPermissionCategory;
      }[];
      roles: Role[];
      members: RoomMember[];
    }
  | { type: "room:error"; code?: string; message: string; text?: boolean; network?: boolean }
  | {
      type: "room:people";
      code: string;
      /**
 * Who can view the channel, online first.
 */
      people: ChannelPerson[];
      /**
 * Only when the server was unable to assemble the list.
 */
      error?: string;
    }
  | {
      type: "room:commands";
      code: string;
      /**
 * Bots that write to the channel and are connected now.
 */
      bots: BotWithCommands[];
    }
  | {
      /**
 * Response to clicking a button on a bot card.
 */
      type: "bot:action:result";
      bot: string;
      room: string;
      action: string;
      ok: boolean;
      /**
 * Why didn't it work (bot down, action he doesn't have...).
 */
      error?: string;
    }
  | {
      type: "room:groups";
      /**
 * `null` = the server has no groups yet; the client assembles the layout.
 */
      layout: RoomLayout | null;
      /**
 * Only the Owner/Administrator organizes the groups.
 */
      canEdit: boolean;
    }
  | { type: "room-joined"; room: Room; peers: RemotePeer[]; moved?: boolean }
  | {
      type: "room:opened";
      code: string;
      roomName: string;
      description?: string;
      icon?: string;
      kind: "text";
      canChat?: boolean;
      canAttach?: boolean;
      canReadHistory?: boolean;
      canSpeak?: boolean;
      canCamera?: boolean;
      canShareScreen?: boolean;
      canUseEffects?: boolean;
      canDeleteMessages?: boolean;
      canPin?: boolean;
      manage?: boolean;
    }
  | {
      type: "resumed";
      id: string;
      token?: string;
      userName: string;
      account: boolean;
      room: Room;
      peers: RemotePeer[];
      profile?: Profile;
    }
  | { type: "resume-failed" }
  | { type: "peer-joined"; peer: RemotePeer }
  | { type: "peer-updated"; peer: RemotePeer }
  | { type: "peer-left"; id: string }
  | { type: "shake"; from: string }
  | { type: "effect:listed"; effects: Effect[] }
  | { type: "effect:new"; effect: Effect }
  | { type: "effect:removed"; id: string }
  | { type: "effect:played"; from: string; id: string; icon: string; text: string }
  | { type: "signal"; from: string; signal: WebRTCSignal }
  | {
      type: "room:network:state";
      code: string;
      enabled: boolean;
      capacity: number;
      provider?: string;
      networkId?: string;
      connected?: number;
    }
  | ({ type: "room:network:credentials" } & VpnCredentials)
  | { type: "member:moved"; id: string; room: string; name: string }
  | { type: "moderation:state"; muted: boolean; deafened: boolean }
  | {
      type: "moderation:result";
      action: "ban" | "mute" | "deafen";
      ok: boolean;
      target?: string;
      targetType?: "ip" | "tag";
      value?: boolean;
      error?: string;
      removed?: number;
      effects?: number;
    }
  | { type: "app:sessions"; sessions: AppSession[] }
  | {
      type: "app:catalog";
      version: number;
      revision: number;
      apps: AppCatalogItem[];
      hidden?: string[];
    }
  | {
      type: "app:joined";
      session: AppSession;
      you: string;
      snapshot: unknown;
    }
  | { type: "app:event"; sessionId: string; from: string; data: unknown }
  | { type: "app:snapshot"; sessionId: string; snapshot: unknown }
  | {
      type: "app:error";
      code: string;
      appId?: string;
      sessionId?: string | null;
    }
  | { type: "ping" }
  | { type: "error"; message: string }
  | ChatMessageFromServer;

export type ClientMessage =
  | { type: "guest"; guestName: string }
  | { type: "register" | "login"; username: string; password: string }
  | { type: "authenticate"; token: string }
  | { type: "renew"; refresh: string }
  | { type: "google:challenge"; nonce?: string }
  | { type: "login:google"; credential: string; challenge: string }
  | { type: "login:central"; token: string; handle?: string }
  | { type: "account:central:unlink" }
  | { type: "logout" }
  | { type: "account:display"; displayName: string }
  | { type: "account:username"; username: string; password: string }
  | { type: "account:language"; language: Language }
  | { type: "role:list" }
  | { type: "role:create"; name: string; color: string; permissions: string[] }
  | {
      type: "role:edit";
      id: string;
      name?: string;
      color?: string;
      permissions?: string[];
    }
  | { type: "role:remove"; id: string }
  | { type: "role:reorder"; ids: string[] }
  | { type: "member:list" }
  | { type: "member:roles"; accountId: string }
  | { type: "member:assign"; accountId: string; roleId: string }
  | { type: "member:remove"; accountId: string; roleId: string }
  | {
      type: "moderation:user";
      action: "ban" | "mute" | "deafen";
      target: { id?: string; accountId?: string; name?: string; tag?: string };
      targetType?: "ip" | "tag";
      value?: boolean;
      reason?: string;
    }
  | { type: "resume"; token: string }
  | { type: "client"; protocol: number; version: string; features?: string[] }
  | { type: "echo"; t: number }
  | { type: "create-room"; code?: string; roomName?: string; kind?: "voice" | "text"; password?: string; temporary?: boolean; vpn?: { enabled: boolean; capacity: number } }
  | { type: "join-room"; code: string; password?: string }
  | { type: "room:permissions"; code: string }
  | { type: "room:delete"; code: string }
  | { type: "room:open"; code: string; password?: string }
  | { type: "room:people"; code: string }
  | { type: "server:people" }
  | { type: "room:commands"; code: string }
  | { type: "bot:action"; bot: string; room: string; action: string }
  | { type: "room:groups" }
  | { type: "room:groups:save"; layout: RoomLayout }
  | {
      type: "room:network:set";
      code: string;
      enabled: boolean;
      capacity: number;
    }
  | { type: "room:network:join"; code: string }
  | { type: "room:network:status"; code: string; connected: boolean }
  | { type: "move:member"; to: string; room: string }
  | {
      type: "room:permission";
      code: string;
      target: string;
      key: RoomPermission;
      /**
 * null = return to inherit.
 */
      value: PermissionValue | null;
    }
  | {
      type: "room:group:permissions";
      groupId: string;
    }
  | {
      type: "room:group:permission";
      groupId: string;
      target: string;
      key: RoomPermission;
      /**
 * null = return to inherit.
 */
      value: PermissionValue | null;
    }
  | {
      type: "room:inherit";
      code: string;
      /**
 * Turn on/off group inheritance. Reversible at any time.
 */
      inherit: boolean;
    }
  | { type: "leave-room" }
  | {
      type: "presence";
      muted: boolean;
      screenSharing: boolean;
      deafened: boolean;
      camera?: boolean;
    }
  | { type: "status"; status: PresenceStatus }
  | { type: "signal"; to: string; signal: WebRTCSignal }
  | { type: "shake"; to?: string }
  | { type: "effect:list" }
  | { type: "effect:play"; id: string }
  | { type: "effect:remove"; id: string }
  | { type: "app:start"; appId: string }
  | { type: "app:join"; sessionId: string }
  | { type: "app:leave"; sessionId: string }
  | { type: "app:end"; sessionId: string }
  | { type: "app:message"; sessionId: string; data: unknown }
  | { type: "app:snapshot"; sessionId: string; data: unknown }
  | { type: "pong" }
  | ChatMessageToServer;
