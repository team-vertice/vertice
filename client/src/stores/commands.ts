// Commands that the bots on each channel announce, to autocomplete the
// composer. Same idea as the people store: a list per room, and whoever talks
// to the socket is lib/rooms/commands.
import { create } from "zustand";
import type { BotWithCommands } from "@/types/signaling-internal";

interface CommandsState {
  /**
   * By room code: the bots that write in it and what they announce.
   */
  lists: Record<string, BotWithCommands[]>;
  /**
   * Rooms whose response has not yet arrived.
   */
  loading: Record<string, boolean>;

  load: (code: string) => void;
  apply: (code: string, bots: BotWithCommands[]) => void;
  forget: (code: string) => void;
  clear: () => void;
}

export const useCommands = create<CommandsState>((set) => ({
  lists: {},
  loading: {},

  load: (code) =>
    set((state) => ({ loading: { ...state.loading, [code]: true } })),

  apply: (code, bots) =>
    set((state) => ({
      lists: { ...state.lists, [code]: bots },
      loading: { ...state.loading, [code]: false },
    })),

  forget: (code) =>
    set((state) => {
      const lists = { ...state.lists };
      const loading = { ...state.loading };
      delete lists[code];
      delete loading[code];
      return { lists, loading };
    }),

  clear: () => set({ lists: {}, loading: {} }),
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
