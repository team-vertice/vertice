// Global panel effects and who is "playing" one now (the icon appears in the
// card from that person for a few seconds).
import { create } from "zustand";
import type { Efeito } from "@/types/domain";

export interface EfeitoNoCard {
  icone: string;
  texto: string;
  /**
 * Changes with each tap, even of the same effect, to restart the animation.
 */
  toque: number;
}

interface EstadoDosEfeitos {
  lista: Efeito[];
  carregada: boolean;
  /**
 * By participant id.
 */
  tocando: Record<string, EfeitoNoCard>;

  definirLista: (lista: Efeito[]) => void;
  adicionar: (efeito: Efeito) => void;
  remover: (id: string) => void;
  mostrar: (peerId: string, efeito: Omit<EfeitoNoCard, "toque">) => void;
  esconder: (peerId: string, toque: number) => void;
}

let contador = 0;

export const useEfeitos = create<EstadoDosEfeitos>((set) => ({
  lista: [],
  carregada: false,
  tocando: {},

  definirLista: (list) => set({ lista: list, carregada: true }),
  adicionar: (effect) =>
    set((e) => ({
      lista: e.lista.some((x) => x.id === effect.id) ? e.lista : [...e.lista, effect],
    })),
  remover: (id) => set((e) => ({ lista: e.lista.filter((x) => x.id !== id) })),
  mostrar: (peerId, effect) =>
    set((e) => ({ tocando: { ...e.tocando, [peerId]: { ...effect, toque: ++contador } } })),
  // It only goes off if it's still the same touch: a second effect does not disappear with the timer of the first.
  esconder: (peerId, toque) =>
    set((e) => {
      if (e.tocando[peerId]?.toque !== toque) return e;
      const { [peerId]: _, ...resto } = e.tocando;
      return { tocando: resto };
    }),
}));
