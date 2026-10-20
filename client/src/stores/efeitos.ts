// Efeitos do painel global e quem está "tocando" um agora (o ícone aparece no
// card dessa pessoa por alguns segundos).
import { create } from "zustand";
import type { Efeito } from "@/types/domain";

export interface EfeitoNoCard {
  icone: string;
  texto: string;
  /** Muda a cada toque, mesmo do mesmo efeito, para reiniciar a animação. */
  toque: number;
}

interface EstadoDosEfeitos {
  lista: Efeito[];
  carregada: boolean;
  /** Por id do participante. */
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

  definirLista: (lista) => set({ lista, carregada: true }),
  adicionar: (efeito) =>
    set((e) => ({
      lista: e.lista.some((x) => x.id === efeito.id) ? e.lista : [...e.lista, efeito],
    })),
  remover: (id) => set((e) => ({ lista: e.lista.filter((x) => x.id !== id) })),
  mostrar: (peerId, efeito) =>
    set((e) => ({ tocando: { ...e.tocando, [peerId]: { ...efeito, toque: ++contador } } })),
  // Só apaga se ainda for o mesmo toque: um segundo efeito não some com o timer do primeiro.
  esconder: (peerId, toque) =>
    set((e) => {
      if (e.tocando[peerId]?.toque !== toque) return e;
      const { [peerId]: _, ...resto } = e.tocando;
      return { tocando: resto };
    }),
}));
