// Commands that the bots on each channel announce, to autocomplete the
// composer. Same idea as the people store: a list per room, and who is speaking
// with the socket it is lib/salas/comandos.
import { create } from "zustand";
import type { BotComComandos } from "@/types/signaling";

interface EstadoDosComandos {
  /**
 * By room code: the bots that write in it and what they announce.
 */
  listas: Record<string, BotComComandos[]>;
  /**
 * Rooms whose response has not yet arrived.
 */
  carregando: Record<string, boolean>;

  carregar: (code: string) => void;
  aplicar: (code: string, bots: BotComComandos[]) => void;
  esquecer: (code: string) => void;
  limpar: () => void;
}

export const useComandos = create<EstadoDosComandos>((set) => ({
  listas: {},
  carregando: {},

  carregar: (code) =>
    set((estado) => ({ carregando: { ...estado.carregando, [code]: true } })),

  aplicar: (code, bots) =>
    set((estado) => ({
      listas: { ...estado.listas, [code]: bots },
      carregando: { ...estado.carregando, [code]: false },
    })),

  esquecer: (code) =>
    set((estado) => {
      const listas = { ...estado.listas };
      const carregando = { ...estado.carregando };
      delete listas[code];
      delete carregando[code];
      return { listas, carregando };
    }),

  limpar: () => set({ listas: {}, carregando: {} }),
}));

/**
 * The command prefixes that are valid on this channel (`!`, `?`…), without repeating.
 */
export const prefixosDoCanal = (bots: BotComComandos[] | undefined): string[] => [
  ...new Set((bots ?? []).map((bot) => bot.prefixo).filter((p): p is string => Boolean(p))),
];
