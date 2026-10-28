// role screen status. The person talking to the server is lib/cargos; here only if
// combines what arrives and what the interface selected.
import { create } from "zustand";
import type { Cargo, MembroDoServidor } from "@/types/cargos";

interface EstadoDosCargos {
  cargos: Cargo[];
  membros: MembroDoServidor[];
  /**
 * role of the highest role in my profile; 0 for guest.
 */
  meuCargoMaximo: number;
  selecionadoId: string | null;
  carregando: boolean;
  salvando: boolean;
  erro: string | null;

  aplicarLista: (cargos: Cargo[], meuCargoMaximo: number) => void;
  aplicarMembros: (membros: MembroDoServidor[]) => void;
  aplicarMembro: (membro: MembroDoServidor) => void;
  selecionar: (id: string | null) => void;
  definirCarregando: (carregando: boolean) => void;
  definirSalvando: (salvando: boolean) => void;
  definirErro: (erro: string | null) => void;
  limpar: () => void;
}

export const useCargos = create<EstadoDosCargos>((set) => ({
  cargos: [],
  membros: [],
  meuCargoMaximo: 0,
  selecionadoId: null,
  carregando: false,
  salvando: false,
  erro: null,

  aplicarLista: (roles, meuCargoMaximo) =>
    set((state) => {
      const ordenados = [...roles].sort(
        (a, b) => Number(b.posicao) - Number(a.posicao),
      );
      return {
        cargos: ordenados,
        meuCargoMaximo,
        carregando: false,
        selecionadoId:
          state.selecionadoId && ordenados.some((c) => c.id === state.selecionadoId)
            ? state.selecionadoId
            : (ordenados[0]?.id ?? null),
      };
    }),

  aplicarMembros: (members) => set({ membros: members }),
  aplicarMembro: (member) =>
    set((state) => ({
      membros: state.membros.some((item) => item.contaId === member.contaId)
        ? state.membros.map((item) =>
            item.contaId === member.contaId ? member : item,
          )
        : [...state.membros, member],
    })),
  selecionar: (selecionadoId) => set({ selecionadoId, erro: null }),
  definirCarregando: (carregando) => set({ carregando }),
  definirSalvando: (salvando) => set({ salvando }),
  definirErro: (error) => set({ erro: error }),
  limpar: () =>
    set({
      cargos: [],
      membros: [],
      meuCargoMaximo: 0,
      selecionadoId: null,
      carregando: false,
      salvando: false,
      erro: null,
    }),
}));
