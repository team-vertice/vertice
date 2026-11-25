// State of a room's permissions screen. Whoever talks to the server is
// lib/rooms; here only what arrives and the selected target are combined.
import { create } from "zustand";
import {
  ROOM_PERMISSION_CATALOG,
  type Role,
  type RoomPermission,
  type RoomPermissionCategory,
  type RoomPermissions,
  type PermissionValue,
} from "@/types/roles";
import type { RoomMember } from "@/types/signaling-internal";

export interface CatalogItem {
  key: RoomPermission;
  label: string;
  description: string;
  category: RoomPermissionCategory;
}

interface WireCatalogItem {
  chave: RoomPermission;
  rotulo: string;
  descricao: string;
  categoria?: RoomPermissionCategory;
}

interface PermissionsState {
  /**
 * What is open on the screen: a room or a group; null = closed.
 */
  alvo: PermissionTarget | null;
  /**
 * Standard room (Courtyard, Studio, Balcony): cannot be deleted.
 */
  permanente: boolean;
  /**
 * Does the room inherit its group's exceptions? (group: always false)
 */
  herdaGrupo: boolean;
  /**
 * Open Room Group — that's what the legacy switch offers.
 */
  grupo: RoomGroupState | null;
  carregando: boolean;
  salvando: boolean;
  erro: string | null;
  permissoes: RoomPermissions;
  catalogo: CatalogItem[];
  cargos: Role[];
  membros: RoomMember[];

  abrir: (alvo: PermissionTarget) => void;
  fechar: () => void;
  aplicar: (dados: {
    alvo: PermissionTarget;
    permanente?: boolean;
    herdaGrupo?: boolean;
    grupo?: RoomGroupState | null;
    permissoes: RoomPermissions;
    catalogo?: WireCatalogItem[];
    cargos: Role[];
    membros: RoomMember[];
  }) => void;
  definirSalvando: (salvando: boolean) => void;
  definirErro: (erro: string | null) => void;
}

/**
 * Identity of what is open: room (code) or group (id + name).
 */
export interface PermissionTarget {
  tipo: "sala" | "grupo";
  id: string;
  /**
 * Group name; the room is known by code.
 */
  nome?: string;
}

export interface RoomGroupState {
  id: string;
  nome: string;
  permissoes: RoomPermissions;
}

const VAZIO = {
  permanente: false,
  herdaGrupo: false,
  grupo: null,
  carregando: false,
  salvando: false,
  erro: null,
  permissoes: {} as RoomPermissions,
  cargos: [] as Role[],
  membros: [] as RoomMember[],
};

export const useRoomPermissions = create<PermissionsState>((set) => ({
  alvo: null,
  catalogo: ROOM_PERMISSION_CATALOG,
  ...VAZIO,

  abrir: (alvo) => set({ alvo, catalogo: ROOM_PERMISSION_CATALOG, ...VAZIO, carregando: true }),
  fechar: () => set({ alvo: null, ...VAZIO }),
  aplicar: ({ alvo, permanente, herdaGrupo, grupo, permissoes, catalogo, cargos, membros }) =>
    set((state) => {
      // Response from another target (screen switched or closed) does not overwrite anything.
      if (!state.alvo || state.alvo.tipo !== alvo.tipo || state.alvo.id !== alvo.id)
        return state;
      return {
        permanente: Boolean(permanente),
        herdaGrupo: Boolean(herdaGrupo),
        grupo: grupo ?? null,
        carregando: false,
        salvando: false,
        erro: null,
        permissoes: permissoes ?? {},
        catalogo: catalogo?.length
          ? catalogo.map((item) => ({
              key: item.chave,
              label: item.rotulo,
              description: item.descricao,
              category: item.categoria ?? "geral",
            }))
          : state.catalogo,
        cargos,
        membros,
      };
    }),
  definirSalvando: (salvando) => set({ salvando }),
  definirErro: (error) => set({ erro: error, carregando: false, salvando: false }),
}));

/**
 * Target raw exception: "allow" | "deny" | undefined (inherits).
 */
export const exceptionValue = (
  permissions: RoomPermissions,
  alvo: string,
  key: RoomPermission,
): PermissionValue | undefined => permissions?.[alvo]?.[key];
