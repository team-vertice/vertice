// Who sees each channel, as the server ordered. The panels (the little ball of
// the text room and the People tab of the chat) read from here; whoever talks to
// the socket is lib/rooms/people. One list per room: the panel and drawer can be
// open in different rooms at the same time.
import { create } from "zustand";
import type { ChannelPerson } from "@/types/signaling-internal";

interface PeopleState {
  /**
   * By room code: the last list received.
   */
  lists: Record<string, ChannelPerson[]>;
  /**
   * Rooms whose response has not yet arrived.
   */
  loading: Record<string, boolean>;
  error: Record<string, string | null>;

  /**
   * Mark the order in progress (the store does not talk to the socket).
   */
  load: (code: string) => void;
  /**
   * Server response, including presence updates.
   */
  apply: (code: string, people: ChannelPerson[], error?: string | null) => void;
  /**
   * The room is gone: nothing to show.
   */
  forget: (code: string) => void;
  /**
   * End of session: the next person does not see the list of those who left.
   */
  clear: () => void;
}

export const usePeople = create<PeopleState>((set) => ({
  lists: {},
  loading: {},
  error: {},

  load: (code) =>
    set((state) => ({
      loading: { ...state.loading, [code]: true },
      error: { ...state.error, [code]: null },
    })),

  apply: (code, people, failure = null) =>
    set((state) => ({
      lists: { ...state.lists, [code]: people },
      loading: { ...state.loading, [code]: false },
      error: { ...state.error, [code]: failure },
    })),

  forget: (code) =>
    set((state) => {
      const lists = { ...state.lists };
      const loading = { ...state.loading };
      const error = { ...state.error };
      delete lists[code];
      delete loading[code];
      delete error[code];
      return { lists, loading, error };
    }),

  clear: () => set({ lists: {}, loading: {}, error: {} }),
}));

/**
 * How many people on the list are online now.
 */
export const countOnline = (people: ChannelPerson[] | undefined): number =>
  (people ?? []).filter(
    (person) => person.online && person.status !== "invisible",
  ).length;
