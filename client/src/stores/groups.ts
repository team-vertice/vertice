// Room groups, as the server ordered. Everyone sees the same ones; only Owner and
// Administrator can edit (`canEdit`). Whoever talks to the socket is
// lib/rooms/groups; here is just what the screen draws.
import { create } from "zustand";
import type { RoomLayout } from "@/lib/rooms/layout";

interface GroupsState {
  /**
   * Server layout; `null` = it has no groups (the client assembles the layout).
   */
  layout: RoomLayout | null;
  canEdit: boolean;
  /**
   * The server has already responded in this session.
   */
  received: boolean;

  apply: (layout: RoomLayout | null, canEdit: boolean) => void;
  /**
   * Optimistic local change (server confirms with a broadcast).
   */
  set: (layout: RoomLayout) => void;
  forget: () => void;
}

export const useGroups = create<GroupsState>((set) => ({
  layout: null,
  canEdit: false,
  received: false,

  apply: (layout, canEdit) => set({ layout, canEdit, received: true }),

  set: (layout) => set({ layout }),

  forget: () => set({ layout: null, canEdit: false, received: false }),
}));
