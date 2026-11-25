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

interface WirePermissionTarget {
  tipo: "sala" | "grupo";
  id: string;
  nome?: string;
}

interface WireGroupState {
  id: string;
  nome: string;
  permissoes: RoomPermissions;
}

interface WirePermissionsResponse {
  alvo: WirePermissionTarget;
  permanente?: boolean;
  herdaGrupo?: boolean;
  grupo?: WireGroupState | null;
  permissoes: RoomPermissions;
  catalogo?: WireCatalogItem[];
  cargos: Role[];
  membros: RoomMember[];
}

interface RoomPermissionsState {
  /**
   * What is open on the screen: a room or a group; null = closed.
   */
  target: PermissionTarget | null;
  /**
   * Standard room (Courtyard, Studio, Balcony): cannot be deleted.
   */
  permanent: boolean;
  /**
   * Does the room inherit its group's exceptions? (group: always false)
   */
  inheritsGroup: boolean;
  /**
   * Open Room Group — that's what the legacy switch offers.
   */
  group: RoomGroupState | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  permissions: RoomPermissions;
  catalog: CatalogItem[];
  roles: Role[];
  members: RoomMember[];

  open: (target: PermissionTarget) => void;
  close: () => void;
  apply: (data: WirePermissionsResponse) => void;
  setSaving: (saving: boolean) => void;
  setError: (error: string | null) => void;
}

/**
 * Identity of what is open: room (code) or group (id + name).
 */
export interface PermissionTarget {
  type: "room" | "group";
  id: string;
  /**
   * Group name; the room is known by code.
   */
  name?: string;
}

export interface RoomGroupState {
  id: string;
  name: string;
  permissions: RoomPermissions;
}

const EMPTY = {
  permanent: false,
  inheritsGroup: false,
  group: null,
  loading: false,
  saving: false,
  error: null,
  permissions: {} as RoomPermissions,
  roles: [] as Role[],
  members: [] as RoomMember[],
};

export const useRoomPermissions = create<RoomPermissionsState>((set) => ({
  target: null,
  catalog: ROOM_PERMISSION_CATALOG,
  ...EMPTY,

  open: (target) =>
    set({ target, catalog: ROOM_PERMISSION_CATALOG, ...EMPTY, loading: true }),
  close: () => set({ target: null, ...EMPTY }),
  apply: ({
    alvo,
    permanente,
    herdaGrupo,
    grupo,
    permissoes,
    catalogo,
    cargos,
    membros,
  }) =>
    set((state) => {
      const target: PermissionTarget = {
        type: alvo.tipo === "grupo" ? "group" : "room",
        id: alvo.id,
        name: alvo.nome,
      };
      // Response from another target (screen switched or closed) does not overwrite anything.
      if (
        !state.target ||
        state.target.type !== target.type ||
        state.target.id !== target.id
      )
        return state;
      return {
        permanent: Boolean(permanente),
        inheritsGroup: Boolean(herdaGrupo),
        group: grupo
          ? { id: grupo.id, name: grupo.nome, permissions: grupo.permissoes }
          : null,
        loading: false,
        saving: false,
        error: null,
        permissions: permissoes ?? {},
        catalog: catalogo?.length
          ? catalogo.map((item) => ({
              key: item.chave,
              label: item.rotulo,
              description: item.descricao,
              category: item.categoria ?? "geral",
            }))
          : state.catalog,
        roles: cargos,
        members: membros,
      };
    }),
  setSaving: (saving) => set({ saving }),
  setError: (error) => set({ error, loading: false, saving: false }),
}));

/**
 * Target raw exception: "allow" | "deny" | undefined (inherits).
 */
export const exceptionValue = (
  permissions: RoomPermissions,
  target: string,
  key: RoomPermission,
): PermissionValue | undefined => permissions?.[target]?.[key];
