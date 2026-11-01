// Who sees each channel, as the server ordered. The panels (the little ball of
// text room and the People tab of the chat) read from here; whoever talks to the socket is
// lib/rooms/people. One list per room: the panel and drawer can be
// open in different rooms at the same time.
import { create } from "zustand";
import type { ChannelPerson } from "@/types/signaling-internal";

interface PeopleState {
  /**
 * By room code: the last list received.
 */
  listas: Record<string, ChannelPerson[]>;
  /**
 * Rooms whose response has not yet arrived.
 */
  carregando: Record<string, boolean>;
  erro: Record<string, string | null>;

  /**
 * Mark the order in progress (the store does not talk to the socket).
 */
  carregar: (code: string) => void;
  /**
 * Server response, including presence updates.
 */
  aplicar: (code: string, pessoas: ChannelPerson[], erro?: string | null) => void;
  /**
 * The room is gone: nothing to show.
 */
  esquecer: (code: string) => void;
  /**
 * End of session: the next person does not see the list of those who left.
 */
  limpar: () => void;
}

export const usePeople = create<PeopleState>((set) => ({
  listas: {},
  carregando: {},
  erro: {},

  carregar: (code) =>
    set((state) => ({
      carregando: { ...state.carregando, [code]: true },
      erro: { ...state.erro, [code]: null },
    })),

  aplicar: (code, people, failure = null) =>
    set((state) => ({
      listas: { ...state.listas, [code]: people },
      carregando: { ...state.carregando, [code]: false },
      erro: { ...state.erro, [code]: failure },
    })),

  esquecer: (code) =>
    set((state) => {
      const listas = { ...state.listas };
      const carregando = { ...state.carregando };
      const error = { ...state.erro };
      delete listas[code];
      delete carregando[code];
      delete error[code];
      return { listas, carregando, erro: error };
    }),

  limpar: () => set({ listas: {}, carregando: {}, erro: {} }),
}));

/**
 * How many people on the list are online now.
 */
export const quantasOnline = (people: ChannelPerson[] | undefined): number =>
  (people ?? []).filter(
    (person) => person.online && person.status !== "invisivel",
  ).length;
