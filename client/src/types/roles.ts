// Account contracts and roles. Mirror server/accounts/: the server is
// JavaScript does not share types, so the two sides go hand in hand.

import type { Language } from "@/i18n/languages";

export type Permission =
  | "administrador"
  | "gerenciar_cargos"
  | "gerenciar_membros"
  | "banir_membros"
  | "silenciar_membros"
  | "ensurdecer_membros"
  | "mover_membros"
  | "moderar_chat"
  | "gerenciar_efeitos"
  | "adicionar_efeitos"
  | "gerenciar_salas";

export interface Role {
  id: string;
  name: string;
  color: string;
  position: number;
  permissions: Permission[];
  system: boolean;
}

export interface RoleSummary {
  name: string;
  color: string;
  /** System role identifier, used to localize the default name. */
  id?: string;
  system?: boolean;
  /** True for the Owner pseudo-role. */
  owner?: boolean;
}

export interface Profile {
  /**
   * Null on guest, who has no account.
   */
  id: string | null;
  /**
   * Login: this is what you type to enter.
   */
  userName: string;
  /**
   * Name that others see (chat, list of those who can see, `@`).
   */
  displayName?: string;
  /** Avatar image or GIF, served from the bucket. */
  avatar?: string | null;
  avatarMime?: string | null;
  email?: string | null;
  /**
   * Language chosen in the account; null = inherits the default from the instance.
   */
  language?: Language | null;
  owner: boolean;
  guest: boolean;
  /**
   * The account has its own password (a Google-only account does not).
   */
  hasPassword?: boolean;
  /**
   * Deadline for changing login; comes calculated from the server.
   */
  usernameChange?: UsernameChange;
  roles: Role[];
  permissions: Permission[];
}

/**
 * When the login may change again. `proximaEm: null` = can now.
 */
export interface UsernameChange {
  days: number;
  nextChangeAt: number | null;
  daysLeft?: number;
}

export interface ServerMember {
  accountId: string;
  userName: string;
  displayName?: string;
  /** Avatar image or GIF, served from the bucket. */
  avatar?: string | null;
  avatarMime?: string | null;
  email: string | null;
  owner: boolean;
  roles: Role[];
}

/**
 * Catalog shown in the job editor; the order is that of the screen.
 */
export const PERMISSION_CATALOG: {
  chave: Permission;
  rotulo: string;
  descricao: string;
  rotuloKey?: `roles.permissionsCatalog.${Permission}.label`;
  descricaoKey?: `roles.permissionsCatalog.${Permission}.description`;
}[] = [
  {
    chave: "administrador",
    rotulo: "Administrator",
    descricao: "Full access, except changing the Owner.",
    rotuloKey: "roles.permissionsCatalog.administrador.label",
    descricaoKey: "roles.permissionsCatalog.administrador.description",
  },
  {
    chave: "gerenciar_cargos",
    rotulo: "Manage roles",
    descricao: "Create, edit, delete and reorder roles below your own.",
    rotuloKey: "roles.permissionsCatalog.gerenciar_cargos.label",
    descricaoKey: "roles.permissionsCatalog.gerenciar_cargos.description",
  },
  {
    chave: "gerenciar_membros",
    rotulo: "Manage members",
    descricao: "Assign and remove roles below your own.",
    rotuloKey: "roles.permissionsCatalog.gerenciar_membros.label",
    descricaoKey: "roles.permissionsCatalog.gerenciar_membros.description",
  },
  {
    chave: "banir_membros",
    rotulo: "Ban members",
    descricao: "Ban by IP and delete the person's content on the server.",
    rotuloKey: "roles.permissionsCatalog.banir_membros.label",
    descricaoKey: "roles.permissionsCatalog.banir_membros.description",
  },
  {
    chave: "silenciar_membros",
    rotulo: "Mute members",
    descricao: "Mute another person's microphone on the server.",
    rotuloKey: "roles.permissionsCatalog.silenciar_membros.label",
    descricaoKey: "roles.permissionsCatalog.silenciar_membros.description",
  },
  {
    chave: "ensurdecer_membros",
    rotulo: "Deafen members",
    descricao: "Deafen another person on the server.",
    rotuloKey: "roles.permissionsCatalog.ensurdecer_membros.label",
    descricaoKey: "roles.permissionsCatalog.ensurdecer_membros.description",
  },
  {
    chave: "mover_membros",
    rotulo: "Move members",
    descricao: "Move people between voice rooms.",
    rotuloKey: "roles.permissionsCatalog.mover_membros.label",
    descricaoKey: "roles.permissionsCatalog.mover_membros.description",
  },
  {
    chave: "moderar_chat",
    rotulo: "Moderate chat",
    descricao: "Pin and delete anyone's messages.",
    rotuloKey: "roles.permissionsCatalog.moderar_chat.label",
    descricaoKey: "roles.permissionsCatalog.moderar_chat.description",
  },
  {
    chave: "gerenciar_efeitos",
    rotulo: "Manage effects",
    descricao: "Delete sound effects created by other people.",
    rotuloKey: "roles.permissionsCatalog.gerenciar_efeitos.label",
    descricaoKey: "roles.permissionsCatalog.gerenciar_efeitos.description",
  },
  {
    chave: "adicionar_efeitos",
    rotulo: "Add effects",
    descricao: "Create new sound effects in the panel.",
    rotuloKey: "roles.permissionsCatalog.adicionar_efeitos.label",
    descricaoKey: "roles.permissionsCatalog.adicionar_efeitos.description",
  },
  {
    chave: "gerenciar_salas",
    rotulo: "Manage rooms",
    descricao: "Change access and chat permissions for any room.",
    rotuloKey: "roles.permissionsCatalog.gerenciar_salas.label",
    descricaoKey: "roles.permissionsCatalog.gerenciar_salas.description",
  },
];

/**
 * Permissions that only exist within a room (Discord style).
 */
export type RoomPermission =
  | "acessar"
  | "gerenciar_sala"
  | "gerenciar_permissoes"
  | "ler_historico"
  | "conversar"
  | "anexar_arquivos"
  | "incorporar_links"
  | "mencionar_todos"
  | "usar_bots"
  | "fixar_mensagens"
  | "apagar_mensagens"
  | "conectar"
  | "falar"
  | "ligar_camera"
  | "compartilhar_tela"
  | "usar_efeitos"
  | "usar_rede"
  | "gerenciar_rede";

export type RoomPermissionCategory = "geral" | "texto" | "voz";

/**
 * Absent = inherits. There is no third value: it avoids an impossible state.
 */
export type PermissionValue = "permitir" | "negar";

export type RoomExceptions = Partial<Record<RoomPermission, PermissionValue>>;

/**
 * target → key → value. Targets: `@all`, `cargo:<id>`, `conta:<id>`.
 */
export type RoomPermissions = Record<string, RoomExceptions>;

export const TARGET_ALL = "@all";

export const roleTarget = (id: string) => `cargo:${id}`;
export const accountTarget = (id: string) => `conta:${id}`;

export const ROOM_PERMISSION_CATALOG: {
  chave: RoomPermission;
  rotulo: string;
  descricao: string;
  categoria: RoomPermissionCategory;
  rotuloKey?: `rooms.permissions.catalog.${RoomPermission}.label`;
  descricaoKey?: `rooms.permissions.catalog.${RoomPermission}.description`;
}[] = [
  {
    chave: "acessar",
    rotulo: "View and join",
    descricao: "See the room in the list, join it and open the chat.",
    categoria: "geral",
    rotuloKey: "rooms.permissions.catalog.acessar.label",
    descricaoKey: "rooms.permissions.catalog.acessar.description",
  },
  {
    chave: "gerenciar_sala",
    rotulo: "Manage room",
    descricao: "Rename, delete the room and organize the sidebar groups.",
    categoria: "geral",
    rotuloKey: "rooms.permissions.catalog.gerenciar_sala.label",
    descricaoKey: "rooms.permissions.catalog.gerenciar_sala.description",
  },
  {
    chave: "gerenciar_permissoes",
    rotulo: "Manage permissions",
    descricao: "Open this screen and change who can do what in this room.",
    categoria: "geral",
    rotuloKey: "rooms.permissions.catalog.gerenciar_permissoes.label",
    descricaoKey: "rooms.permissions.catalog.gerenciar_permissoes.description",
  },
  {
    chave: "ler_historico",
    rotulo: "Read history",
    descricao: "See old messages and the room chat.",
    categoria: "texto",
    rotuloKey: "rooms.permissions.catalog.ler_historico.label",
    descricaoKey: "rooms.permissions.catalog.ler_historico.description",
  },
  {
    chave: "conversar",
    rotulo: "Send messages",
    descricao: "Write text messages in the chat.",
    categoria: "texto",
    rotuloKey: "rooms.permissions.catalog.conversar.label",
    descricaoKey: "rooms.permissions.catalog.conversar.description",
  },
  {
    chave: "anexar_arquivos",
    rotulo: "Attach files",
    descricao: "Send images, videos, audio and other files.",
    categoria: "texto",
    rotuloKey: "rooms.permissions.catalog.anexar_arquivos.label",
    descricaoKey: "rooms.permissions.catalog.anexar_arquivos.description",
  },
  {
    chave: "incorporar_links",
    rotulo: "Preview links",
    descricao: "Generate the preview for links pasted in the chat.",
    categoria: "texto",
    rotuloKey: "rooms.permissions.catalog.incorporar_links.label",
    descricaoKey: "rooms.permissions.catalog.incorporar_links.description",
  },
  {
    chave: "mencionar_todos",
    rotulo: "Mention @everyone",
    descricao: "Notify everyone who sees the room with @everyone.",
    categoria: "texto",
    rotuloKey: "rooms.permissions.catalog.mencionar_todos.label",
    descricaoKey: "rooms.permissions.catalog.mencionar_todos.description",
  },
  {
    chave: "usar_bots",
    rotulo: "Use bots",
    descricao: "Press the buttons and use the commands of the room bots.",
    categoria: "texto",
    rotuloKey: "rooms.permissions.catalog.usar_bots.label",
    descricaoKey: "rooms.permissions.catalog.usar_bots.description",
  },
  {
    chave: "fixar_mensagens",
    rotulo: "Pin messages",
    descricao: "Pin and unpin anyone's messages.",
    categoria: "texto",
    rotuloKey: "rooms.permissions.catalog.fixar_mensagens.label",
    descricaoKey: "rooms.permissions.catalog.fixar_mensagens.description",
  },
  {
    chave: "apagar_mensagens",
    rotulo: "Delete messages",
    descricao: "Delete messages sent by other people.",
    categoria: "texto",
    rotuloKey: "rooms.permissions.catalog.apagar_mensagens.label",
    descricaoKey: "rooms.permissions.catalog.apagar_mensagens.description",
  },
  {
    chave: "conectar",
    rotulo: "Connect to the call",
    descricao: "Join the room's voice call.",
    categoria: "voz",
    rotuloKey: "rooms.permissions.catalog.conectar.label",
    descricaoKey: "rooms.permissions.catalog.conectar.description",
  },
  {
    chave: "falar",
    rotulo: "Speak",
    descricao: "Transmit the microphone to the call.",
    categoria: "voz",
    rotuloKey: "rooms.permissions.catalog.falar.label",
    descricaoKey: "rooms.permissions.catalog.falar.description",
  },
  {
    chave: "ligar_camera",
    rotulo: "Turn on camera",
    descricao: "Transmit the camera in the call.",
    categoria: "voz",
    rotuloKey: "rooms.permissions.catalog.ligar_camera.label",
    descricaoKey: "rooms.permissions.catalog.ligar_camera.description",
  },
  {
    chave: "compartilhar_tela",
    rotulo: "Share screen",
    descricao: "Transmit the screen or a window in the call.",
    categoria: "voz",
    rotuloKey: "rooms.permissions.catalog.compartilhar_tela.label",
    descricaoKey: "rooms.permissions.catalog.compartilhar_tela.description",
  },
  {
    chave: "usar_efeitos",
    rotulo: "Play effects",
    descricao: "Play the sound effects in the room.",
    categoria: "voz",
    rotuloKey: "rooms.permissions.catalog.usar_efeitos.label",
    descricaoKey: "rooms.permissions.catalog.usar_efeitos.description",
  },
  {
    chave: "usar_rede",
    rotulo: "Use virtual LAN",
    descricao: "Join the room's VPN/LAN from the desktop app.",
    categoria: "voz",
    rotuloKey: "rooms.permissions.catalog.usar_rede.label",
    descricaoKey: "rooms.permissions.catalog.usar_rede.description",
  },
  {
    chave: "gerenciar_rede",
    rotulo: "Manage virtual LAN",
    descricao: "Enable, disable and change the room's VPN limit.",
    categoria: "voz",
    rotuloKey: "rooms.permissions.catalog.gerenciar_rede.label",
    descricaoKey: "rooms.permissions.catalog.gerenciar_rede.description",
  },
];

export const ROLE_COLORS = [
  "#c7f277",
  "#f0c674",
  "#ef806b",
  "#8ab4f8",
  "#c58af9",
  "#8e938e",
] as const;

export function canInProfile(
  profile: Profile | null,
  key: Permission,
): boolean {
  if (!profile) return false;
  return profile.owner || profile.permissions.includes(key);
}
