// Global panel effects and who is "playing" one now (the icon appears in the
// card from that person for a few seconds).
import { create } from "zustand";
import type { Effect } from "@/types/domain";

export interface EffectOnCard {
  icon: string;
  text: string;
  /**
   * Changes with each tap, even of the same effect, to restart the animation.
   */
  tap: number;
}

interface EffectsState {
  list: Effect[];
  loaded: boolean;
  /**
   * By participant id.
   */
  playing: Record<string, EffectOnCard>;

  setList: (list: Effect[]) => void;
  add: (effect: Effect) => void;
  remove: (id: string) => void;
  show: (peerId: string, effect: Omit<EffectOnCard, "tap">) => void;
  hide: (peerId: string, tap: number) => void;
}

let counter = 0;

export const useEffects = create<EffectsState>((set) => ({
  list: [],
  loaded: false,
  playing: {},

  setList: (list) => set({ list, loaded: true }),
  add: (effect) =>
    set((state) => ({
      list: state.list.some((item) => item.id === effect.id)
        ? state.list
        : [...state.list, effect],
    })),
  remove: (id) =>
    set((state) => ({ list: state.list.filter((item) => item.id !== id) })),
  show: (peerId, effect) =>
    set((state) => ({
      playing: { ...state.playing, [peerId]: { ...effect, tap: ++counter } },
    })),
  // It only goes off if it's still the same tap: a second effect does not disappear with the timer of the first.
  hide: (peerId, tap) =>
    set((state) => {
      if (state.playing[peerId]?.tap !== tap) return state;
      const { [peerId]: _, ...rest } = state.playing;
      return { playing: rest };
    }),
}));
