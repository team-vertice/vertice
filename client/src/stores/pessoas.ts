// Who sees each channel, as the server ordered. The panels (the little ball of
// text room and the People tab of the chat) read from here; whoever talks to the socket is
// lib/rooms/people. One list per room: the panel and drawer can be
// open in different rooms at the same time.
import { create } from "zustand";
import type { PessoaDoCanal } from "@/types/signaling";

interface EstadoDasPessoas {
  /**
 * By room code: the last list received.
 */
  listas: Record<string, PessoaDoCanal[]>;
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
  aplicar: (code: string, pessoas: PessoaDoCanal[], erro?: string | null) => void;
  /**
 * The room is gone: nothing to show.
 */
  esquecer: (code: string) => void;
  /**
 * End of session: the next person does not see the list of those who left.
 */
  limpar: () => void;
}

export const usePessoas = create<EstadoDasPessoas>((set) => ({
  listas: {},
  carregando: {},
  erro: {},

  carregar: (code) =>
    set((estado) => ({
      carregando: { ...estado.carregando, [code]: true },
      erro: { ...estado.erro, [code]: null },
    })),

  aplicar: (code, pessoas, erro = null) =>
    set((estado) => ({
      listas: { ...estado.listas, [code]: pessoas },
      carregando: { ...estado.carregando, [code]: false },
      erro: { ...estado.erro, [code]: erro },
    })),

  esquecer: (code) =>
    set((estado) => {
      const listas = { ...estado.listas };
      const carregando = { ...estado.carregando };
      const erro = { ...estado.erro };
      delete listas[code];
      delete carregando[code];
      delete erro[code];
      return { listas, carregando, erro };
    }),

  limpar: () => set({ listas: {}, carregando: {}, erro: {} }),
}));

/**
 * How many people on the list are online now.
 */
export const quantasOnline = (pessoas: PessoaDoCanal[] | undefined): number =>
  (pessoas ?? []).filter((pessoa) => pessoa.online).length;
