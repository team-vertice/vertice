// State of the Account tab while it is saving: this alone needs to trigger
// rendering. The profile (login, nickname, term) comes from the server and lives in
// stores/call — duplicating it here would create two sources of truth.
import { create } from "zustand";

interface IdentityState {
  saving: boolean;
  error: string | null;

  setSaving: (saving: boolean) => void;
  setError: (error: string | null) => void;
  /**
   * End of session: the next person does not see the previous person's error.
   */
  clear: () => void;
}

export const useIdentity = create<IdentityState>((set) => ({
  saving: false,
  error: null,

  setSaving: (saving) => set({ saving }),
  setError: (error) => set({ error }),
  clear: () => set({ saving: false, error: null }),
}));
