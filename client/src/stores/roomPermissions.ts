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
  key: RoomPermission;
  label: string;
  description: string;
  category?: RoomPermissionCategory;
}

interface WirePermissionTarget {
  type: "room" | "group";
  id: string;
  name?: string;
}

interface WireGroupState {
  id: string;
  name: string;
  permissions: RoomPermissions;
}

interface WirePermissionsResponse {
  target: WirePermissionTarget;
  permanent?: boolean;
  inheritsGroup?: boolean;
  group?: WireGroupState | null;
  permissions: RoomPermissions;
  catalog?: WireCatalogItem[];
  roles: Role[];
  members: RoomMember[];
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
    target: wireTarget,
    permanent,
    inheritsGroup,
    group,
    permissions,
    catalog,
    roles,
    members,
  }) =>
    set((state) => {
      const target: PermissionTarget = {
        type: wireTarget.type,
        id: wireTarget.id,
        name: wireTarget.name,
      };
      // Response from another target (screen switched or closed) does not overwrite anything.
      if (
        !state.target ||
        state.target.type !== target.type ||
        state.target.id !== target.id
      )
        return state;
      return {
        permanent: Boolean(permanent),
        inheritsGroup: Boolean(inheritsGroup),
        group,
        loading: false,
        saving: false,
        error: null,
        permissions: permissions ?? {},
        catalog: catalog?.length
          ? catalog.map((item) => ({
              key: item.key,
              label: item.label,
              description: item.description,
              category: item.category ?? "geral",
            }))
          : state.catalog,
        roles,
        members,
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
