// role screen status. The person talking to the server is lib/roles; here only if
// combines what arrives and what the interface selected.
import { create } from "zustand";
import type { Role, ServerMember } from "@/types/roles";

interface RolesState {
  cargos: Role[];
  membros: ServerMember[];
  /**
 * role of the highest role in my profile; 0 for guest.
 */
  meuCargoMaximo: number;
  selecionadoId: string | null;
  carregando: boolean;
  salvando: boolean;
  erro: string | null;

  aplicarLista: (cargos: Role[], meuCargoMaximo: number) => void;
  aplicarMembros: (membros: ServerMember[]) => void;
  aplicarMembro: (membro: ServerMember) => void;
  selecionar: (id: string | null) => void;
  definirCarregando: (carregando: boolean) => void;
  definirSalvando: (salvando: boolean) => void;
  definirErro: (erro: string | null) => void;
  limpar: () => void;
}

export const useRoles = create<RolesState>((set) => ({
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
        (a, b) => Number(b.position) - Number(a.position),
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
      membros: state.membros.some((item) => item.accountId === member.accountId)
        ? state.membros.map((item) =>
            item.accountId === member.accountId ? member : item,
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
