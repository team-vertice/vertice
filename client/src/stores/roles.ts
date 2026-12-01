// Role screen status. The person talking to the server is lib/roles; here only
// what arrives and what the interface selected are combined.
import { create } from "zustand";
import type { Role, ServerMember } from "@/types/roles";

interface RolesState {
  roles: Role[];
  members: ServerMember[];
  /**
   * role of the highest role in my profile; 0 for guest.
   */
  myMaxRole: number;
  selectedId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;

  applyList: (roles: Role[], myMaxRole: number) => void;
  applyMembers: (members: ServerMember[]) => void;
  applyMember: (member: ServerMember) => void;
  select: (id: string | null) => void;
  setLoading: (loading: boolean) => void;
  setSaving: (saving: boolean) => void;
  setError: (error: string | null) => void;
  clear: () => void;
}

export const useRoles = create<RolesState>((set) => ({
  roles: [],
  members: [],
  myMaxRole: 0,
  selectedId: null,
  loading: false,
  saving: false,
  error: null,

  applyList: (roles, myMaxRole) =>
    set((state) => {
      const sorted = [...roles].sort(
        (a, b) => Number(b.position) - Number(a.position),
      );
      return {
        roles: sorted,
        myMaxRole,
        loading: false,
        selectedId:
          state.selectedId && sorted.some((role) => role.id === state.selectedId)
            ? state.selectedId
            : (sorted[0]?.id ?? null),
      };
    }),

  applyMembers: (members) => set({ members }),
  applyMember: (member) =>
    set((state) => ({
      members: state.members.some((item) => item.accountId === member.accountId)
        ? state.members.map((item) =>
            item.accountId === member.accountId ? member : item,
          )
        : [...state.members, member],
    })),
  select: (selectedId) => set({ selectedId, error: null }),
  setLoading: (loading) => set({ loading }),
  setSaving: (saving) => set({ saving }),
  setError: (error) => set({ error }),
  clear: () =>
    set({
      roles: [],
      members: [],
      myMaxRole: 0,
      selectedId: null,
      loading: false,
      saving: false,
      error: null,
    }),
}));
