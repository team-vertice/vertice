// Room groups, as the server ordered. Everyone sees the same ones; only owner and
// Administrator can edit (`podeEditar`). Whoever talks to the socket is
// lib/rooms/groups; here is just what the screen draws.
import { create } from "zustand";
import type { LayoutDasSalas } from "@/lib/rooms/layout";

interface EstadoDosGrupos {
  /**
 * Server layout; `null` = it has no groups (the client assembles the pattern).
 */
  layout: LayoutDasSalas | null;
  podeEditar: boolean;
  /**
 * The server has already responded in this session.
 */
  recebido: boolean;

  aplicar: (layout: LayoutDasSalas | null, podeEditar: boolean) => void;
  /**
 * Optimistic local change (server confirms with a broadcast).
 */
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
