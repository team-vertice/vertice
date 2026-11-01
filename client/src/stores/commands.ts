// Commands that the bots on each channel announce, to autocomplete the
// composer. Same idea as the people store: a list per room, and who is speaking
// with the socket it is lib/rooms/comandos.
import { create } from "zustand";
import type { BotWithCommands } from "@/types/signaling-internal";

interface CommandsState {
  /**
 * By room code: the bots that write in it and what they announce.
 */
  listas: Record<string, BotWithCommands[]>;
  /**
 * Rooms whose response has not yet arrived.
 */
  carregando: Record<string, boolean>;

  carregar: (code: string) => void;
  aplicar: (code: string, bots: BotWithCommands[]) => void;
  esquecer: (code: string) => void;
  limpar: () => void;
}

export const useCommands = create<CommandsState>((set) => ({
  listas: {},
  carregando: {},

  carregar: (code) =>
    set((state) => ({ carregando: { ...state.carregando, [code]: true } })),

  aplicar: (code, bots) =>
    set((state) => ({
      listas: { ...state.listas, [code]: bots },
      carregando: { ...state.carregando, [code]: false },
    })),

  esquecer: (code) =>
    set((state) => {
      const listas = { ...state.listas };
      const carregando = { ...state.carregando };
      delete listas[code];
      delete carregando[code];
      return { listas, carregando };
    }),

  limpar: () => set({ listas: {}, carregando: {} }),
}));

/**
 * The command prefixes that are valid on this channel (`!`, `?`…), without repeating.
 */
export const channelPrefixes = (bots: BotWithCommands[] | undefined): string[] => [
  ...new Set(
    (bots ?? [])
      .map((bot) => bot.prefix ?? bot.prefixo)
      .filter((prefix): prefix is string => Boolean(prefix)),
  ),
];
