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
  | "gerenciar_salas"
  | "gerenciar_tela_inicial"
  | "gerenciar_apps";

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
  /** Official account linked to this local identity, when any. */
  central?: {
    provider: string;
    subject: string;
    displayName?: string | null;
    username?: string | null;
  } | null;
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
  key: Permission;
  label: string;
  description: string;
  labelKey?: `roles.permissionsCatalog.${Permission}.label`;
  descriptionKey?: `roles.permissionsCatalog.${Permission}.description`;
}[] = [
  {
    key: "administrador",
    label: "Administrator",
    description: "Full access, except changing the Owner.",
    labelKey: "roles.permissionsCatalog.administrador.label",
    descriptionKey: "roles.permissionsCatalog.administrador.description",
  },
  {
    key: "gerenciar_cargos",
    label: "Manage roles",
    description: "Create, edit, delete and reorder roles below your own.",
    labelKey: "roles.permissionsCatalog.gerenciar_cargos.label",
    descriptionKey: "roles.permissionsCatalog.gerenciar_cargos.description",
  },
  {
    key: "gerenciar_membros",
    label: "Manage members",
    description: "Assign and remove roles below your own.",
    labelKey: "roles.permissionsCatalog.gerenciar_membros.label",
    descriptionKey: "roles.permissionsCatalog.gerenciar_membros.description",
  },
  {
    key: "banir_membros",
    label: "Ban members",
    description: "Ban by IP and delete the person's content on the server.",
    labelKey: "roles.permissionsCatalog.banir_membros.label",
    descriptionKey: "roles.permissionsCatalog.banir_membros.description",
  },
  {
    key: "silenciar_membros",
    label: "Mute members",
    description: "Mute another person's microphone on the server.",
    labelKey: "roles.permissionsCatalog.silenciar_membros.label",
    descriptionKey: "roles.permissionsCatalog.silenciar_membros.description",
  },
  {
    key: "ensurdecer_membros",
    label: "Deafen members",
    description: "Deafen another person on the server.",
    labelKey: "roles.permissionsCatalog.ensurdecer_membros.label",
    descriptionKey: "roles.permissionsCatalog.ensurdecer_membros.description",
  },
  {
    key: "mover_membros",
    label: "Move members",
    description: "Move people between voice rooms.",
    labelKey: "roles.permissionsCatalog.mover_membros.label",
    descriptionKey: "roles.permissionsCatalog.mover_membros.description",
  },
  {
    key: "moderar_chat",
    label: "Moderate chat",
    description: "Pin and delete anyone's messages.",
    labelKey: "roles.permissionsCatalog.moderar_chat.label",
    descriptionKey: "roles.permissionsCatalog.moderar_chat.description",
  },
  {
    key: "gerenciar_efeitos",
    label: "Manage effects",
    description: "Delete sound effects created by other people.",
    labelKey: "roles.permissionsCatalog.gerenciar_efeitos.label",
    descriptionKey: "roles.permissionsCatalog.gerenciar_efeitos.description",
  },
  {
    key: "adicionar_efeitos",
    label: "Add effects",
    description: "Create new sound effects in the panel.",
    labelKey: "roles.permissionsCatalog.adicionar_efeitos.label",
    descriptionKey: "roles.permissionsCatalog.adicionar_efeitos.description",
  },
  {
    key: "gerenciar_salas",
    label: "Manage rooms",
    description: "Change access and chat permissions for any room.",
    labelKey: "roles.permissionsCatalog.gerenciar_salas.label",
    descriptionKey: "roles.permissionsCatalog.gerenciar_salas.description",
  },
  {
    key: "gerenciar_tela_inicial",
    label: "Manage home screen",
    description: "Edit the hero, topics and media on the home screen.",
    labelKey: "roles.permissionsCatalog.gerenciar_tela_inicial.label",
    descriptionKey: "roles.permissionsCatalog.gerenciar_tela_inicial.description",
  },
  {
    key: "gerenciar_apps",
    label: "Manage apps",
    description: "Approve, reject, disable and remove community apps.",
    labelKey: "roles.permissionsCatalog.gerenciar_apps.label",
    descriptionKey: "roles.permissionsCatalog.gerenciar_apps.description",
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
  | "usar_apps"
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

export { TARGET_ALL } from "@shared/roles";

export const roleTarget = (id: string) => `cargo:${id}`;
export const accountTarget = (id: string) => `conta:${id}`;

export const ROOM_PERMISSION_CATALOG: {
  key: RoomPermission;
  label: string;
  description: string;
  category: RoomPermissionCategory;
  labelKey?: `rooms.permissions.catalog.${RoomPermission}.label`;
  descriptionKey?: `rooms.permissions.catalog.${RoomPermission}.description`;
}[] = [
  {
    key: "acessar",
    label: "View and join",
    description: "See the room in the list, join it and open the chat.",
    category: "geral",
    labelKey: "rooms.permissions.catalog.acessar.label",
    descriptionKey: "rooms.permissions.catalog.acessar.description",
  },
  {
    key: "gerenciar_sala",
    label: "Manage room",
    description: "Rename, delete the room and organize the sidebar groups.",
    category: "geral",
    labelKey: "rooms.permissions.catalog.gerenciar_sala.label",
    descriptionKey: "rooms.permissions.catalog.gerenciar_sala.description",
  },
  {
    key: "gerenciar_permissoes",
    label: "Manage permissions",
    description: "Open this screen and change who can do what in this room.",
    category: "geral",
    labelKey: "rooms.permissions.catalog.gerenciar_permissoes.label",
    descriptionKey: "rooms.permissions.catalog.gerenciar_permissoes.description",
  },
  {
    key: "ler_historico",
    label: "Read history",
    description: "See old messages and the room chat.",
    category: "texto",
    labelKey: "rooms.permissions.catalog.ler_historico.label",
    descriptionKey: "rooms.permissions.catalog.ler_historico.description",
  },
  {
    key: "conversar",
    label: "Send messages",
    description: "Write text messages in the chat.",
    category: "texto",
    labelKey: "rooms.permissions.catalog.conversar.label",
    descriptionKey: "rooms.permissions.catalog.conversar.description",
  },
  {
    key: "anexar_arquivos",
    label: "Attach files",
    description: "Send images, videos, audio and other files.",
    category: "texto",
    labelKey: "rooms.permissions.catalog.anexar_arquivos.label",
    descriptionKey: "rooms.permissions.catalog.anexar_arquivos.description",
  },
  {
    key: "incorporar_links",
    label: "Preview links",
    description: "Generate the preview for links pasted in the chat.",
    category: "texto",
    labelKey: "rooms.permissions.catalog.incorporar_links.label",
    descriptionKey: "rooms.permissions.catalog.incorporar_links.description",
  },
  {
    key: "mencionar_todos",
    label: "Mention @everyone",
    description: "Notify everyone who sees the room with @everyone.",
    category: "texto",
    labelKey: "rooms.permissions.catalog.mencionar_todos.label",
    descriptionKey: "rooms.permissions.catalog.mencionar_todos.description",
  },
  {
    key: "usar_bots",
    label: "Use bots",
    description: "Press the buttons and use the commands of the room bots.",
    category: "texto",
    labelKey: "rooms.permissions.catalog.usar_bots.label",
    descriptionKey: "rooms.permissions.catalog.usar_bots.description",
  },
  {
    key: "fixar_mensagens",
    label: "Pin messages",
    description: "Pin and unpin anyone's messages.",
    category: "texto",
    labelKey: "rooms.permissions.catalog.fixar_mensagens.label",
    descriptionKey: "rooms.permissions.catalog.fixar_mensagens.description",
  },
  {
    key: "apagar_mensagens",
    label: "Delete messages",
    description: "Delete messages sent by other people.",
    category: "texto",
    labelKey: "rooms.permissions.catalog.apagar_mensagens.label",
    descriptionKey: "rooms.permissions.catalog.apagar_mensagens.description",
  },
  {
    key: "conectar",
    label: "Connect to the call",
    description: "Join the room's voice call.",
    category: "voz",
    labelKey: "rooms.permissions.catalog.conectar.label",
    descriptionKey: "rooms.permissions.catalog.conectar.description",
  },
  {
    key: "falar",
    label: "Speak",
    description: "Transmit the microphone to the call.",
    category: "voz",
    labelKey: "rooms.permissions.catalog.falar.label",
    descriptionKey: "rooms.permissions.catalog.falar.description",
  },
  {
    key: "ligar_camera",
    label: "Turn on camera",
    description: "Transmit the camera in the call.",
    category: "voz",
    labelKey: "rooms.permissions.catalog.ligar_camera.label",
    descriptionKey: "rooms.permissions.catalog.ligar_camera.description",
  },
  {
    key: "compartilhar_tela",
    label: "Share screen",
    description: "Transmit the screen or a window in the call.",
    category: "voz",
    labelKey: "rooms.permissions.catalog.compartilhar_tela.label",
    descriptionKey: "rooms.permissions.catalog.compartilhar_tela.description",
  },
  {
    key: "usar_efeitos",
    label: "Play effects",
    description: "Play the sound effects in the room.",
    category: "voz",
    labelKey: "rooms.permissions.catalog.usar_efeitos.label",
    descriptionKey: "rooms.permissions.catalog.usar_efeitos.description",
  },
  {
    key: "usar_apps",
    label: "Use apps",
    description: "Start and join visual apps in the room.",
    category: "voz",
    labelKey: "rooms.permissions.catalog.usar_apps.label",
    descriptionKey: "rooms.permissions.catalog.usar_apps.description",
  },
  {
    key: "usar_rede",
    label: "Use virtual LAN",
    description: "Join the room's VPN/LAN from the desktop app.",
    category: "voz",
    labelKey: "rooms.permissions.catalog.usar_rede.label",
    descriptionKey: "rooms.permissions.catalog.usar_rede.description",
  },
  {
    key: "gerenciar_rede",
    label: "Manage virtual LAN",
    description: "Enable, disable and change the room's VPN limit.",
    category: "voz",
    labelKey: "rooms.permissions.catalog.gerenciar_rede.label",
    descriptionKey: "rooms.permissions.catalog.gerenciar_rede.description",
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
