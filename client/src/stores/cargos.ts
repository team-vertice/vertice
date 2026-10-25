// Estado da tela de cargos. Quem fala com o servidor é lib/cargos; aqui só se
// junta o que chega e o que a interface selecionou.
import { create } from "zustand";
import type { Cargo, MembroDoServidor } from "@/types/cargos";

interface EstadoDosCargos {
  cargos: Cargo[];
  membros: MembroDoServidor[];
  /** Posição do cargo mais alto do meu perfil; 0 para convidado. */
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

  aplicarLista: (cargos, meuCargoMaximo) =>
    set((estado) => {
      const ordenados = [...cargos].sort(
        (a, b) => Number(b.posicao) - Number(a.posicao),
      );
      return {
        cargos: ordenados,
        meuCargoMaximo,
        carregando: false,
        selecionadoId:
          estado.selecionadoId && ordenados.some((c) => c.id === estado.selecionadoId)
            ? estado.selecionadoId
            : (ordenados[0]?.id ?? null),
      };
    }),

  aplicarMembros: (membros) => set({ membros }),
  aplicarMembro: (membro) =>
    set((estado) => ({
      membros: estado.membros.some((item) => item.contaId === membro.contaId)
        ? estado.membros.map((item) =>
            item.contaId === membro.contaId ? membro : item,
          )
        : [...estado.membros, membro],
    })),
  selecionar: (selecionadoId) => set({ selecionadoId, erro: null }),
  definirCarregando: (carregando) => set({ carregando }),
  definirSalvando: (salvando) => set({ salvando }),
  definirErro: (erro) => set({ erro }),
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
