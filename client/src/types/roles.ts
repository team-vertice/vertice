// Account contracts and roles. Mirror server/accounts/: the server is
// JavaScript does not share types, so the two sides go hand in hand.

import type { Language } from "@/i18n/languages";

export type Permissao =
  | "administrador"
  | "gerenciar_cargos"
  | "gerenciar_membros"
  | "moderar_chat"
  | "gerenciar_efeitos"
  | "adicionar_efeitos"
  | "gerenciar_salas";

export interface Cargo {
  id: string;
  nome: string;
  cor: string;
  posicao: number;
  permissoes: Permissao[];
  sistema: boolean;
}

export interface CargoResumido {
  nome: string;
  cor: string;
  /** System role identifier, used to localize the default name. */
  id?: string;
  sistema?: boolean;
  /** True for the Owner pseudo-role. */
  dono?: boolean;
}

export interface Perfil {
  /**
 * Null on guest, who has no account.
 */
  id: string | null;
  /**
 * Login: this is what you type to enter.
 */
  usuario: string;
  /**
 * Name that others see (chat, list of those who can see, `@`).
 */
  exibicao?: string;
  /** Avatar image or GIF, served from the bucket. */
  avatar?: string | null;
  avatarMime?: string | null;
  email?: string | null;
  /**
 * Language chosen in the account; null = inherits the default from the instance.
 */
  idioma?: Language | null;
  dono: boolean;
  convidado: boolean;
  /**
 * The account has its own password (a Google-only account does not).
 */
  comSenha?: boolean;
  /**
 * Deadline for changing login; comes calculated from the server.
 */
  troca?: TrocaDeUsuario;
  cargos: Cargo[];
  permissoes: Permissao[];
}

/**
 * When the login may change again. `proximaEm: null` = can now.
 */
export interface TrocaDeUsuario {
  dias: number;
  proximaEm: number | null;
  faltamDias?: number;
}

export interface MembroDoServidor {
  contaId: string;
  usuario: string;
  exibicao?: string;
  /** Avatar image or GIF, served from the bucket. */
  avatar?: string | null;
  avatarMime?: string | null;
  email: string | null;
  dono: boolean;
  cargos: Cargo[];
}

/**
 * Catalog shown in the job editor; the order is that of the screen.
 */
export const PERMISSOES: {
  chave: Permissao;
  rotulo: string;
  descricao: string;
  rotuloKey?: `roles.permissionsCatalog.${Permissao}.label`;
  descricaoKey?: `roles.permissionsCatalog.${Permissao}.description`;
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
export type RoomPermission = "acessar" | "conversar";

/**
 * Absent = inherits. There is no third value: it avoids an impossible state.
 */
export type PermissionValue = "permitir" | "negar";

export type ExcecoesDeSala = Partial<Record<RoomPermission, PermissionValue>>;

/**
 * target → key → value. Targets: `@all`, `cargo:<id>`, `conta:<id>`.
 */
export type PermissoesDaSala = Record<string, ExcecoesDeSala>;

export const TARGET_ALL = "@all";

export const roleTarget = (id: string) => `cargo:${id}`;
export const accountTarget = (id: string) => `conta:${id}`;

export const ROOM_PERMISSIONS: {
  chave: RoomPermission;
  rotulo: string;
  descricao: string;
  rotuloKey?: `rooms.permissions.catalog.${RoomPermission}.label`;
  descricaoKey?: `rooms.permissions.catalog.${RoomPermission}.description`;
}[] = [
  {
    chave: "acessar",
    rotulo: "Access the room",
    descricao: "See the room in the list, join the call and read the chat.",
    rotuloKey: "rooms.permissions.catalog.acessar.label",
    descricaoKey: "rooms.permissions.catalog.acessar.description",
  },
  {
    chave: "conversar",
    rotulo: "Send messages",
    descricao: "Write and send files in this room's chat.",
    rotuloKey: "rooms.permissions.catalog.conversar.label",
    descricaoKey: "rooms.permissions.catalog.conversar.description",
  },
];

export const CORES_DE_CARGO = [
  "#c7f277",
  "#f0c674",
  "#ef806b",
  "#8ab4f8",
  "#c58af9",
  "#8e938e",
] as const;

export function podeNoPerfil(
  perfil: Perfil | null,
  key: Permissao,
): boolean {
  if (!perfil) return false;
  return perfil.dono || perfil.permissoes.includes(key);
}
