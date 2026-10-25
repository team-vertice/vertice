// Grupos das salas, como o servidor mandou. Todo mundo vê os mesmos; só Dono e
// Administrador podem editar (`podeEditar`). Quem fala com o socket é
// lib/salas/grupos; aqui fica só o que a tela desenha.
import { create } from "zustand";
import type { LayoutDasSalas } from "@/lib/salas/layout";

interface EstadoDosGrupos {
  /** Layout do servidor; `null` = ele não tem grupos (o cliente monta o padrão). */
  layout: LayoutDasSalas | null;
  podeEditar: boolean;
  /** O servidor já respondeu nesta sessão. */
  recebido: boolean;

  aplicar: (layout: LayoutDasSalas | null, podeEditar: boolean) => void;
  /** Mudança local otimista (o servidor confirma com um broadcast). */
  definir: (layout: LayoutDasSalas) => void;
  esquecer: () => void;
}

export const useGrupos = create<EstadoDosGrupos>((set) => ({
  layout: null,
  podeEditar: false,
  recebido: false,

  aplicar: (layout, podeEditar) => set({ layout, podeEditar, recebido: true }),

  definir: (layout) => set({ layout }),

  esquecer: () => set({ layout: null, podeEditar: false, recebido: false }),
}));
