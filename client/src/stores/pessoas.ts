// Quem enxerga cada canal, como o servidor mandou. Os painéis (a bolinha da
// sala de texto e a aba Pessoas do chat) leem daqui; quem fala com o socket é
// lib/salas/pessoas. Uma lista por sala: o painel e a gaveta podem estar
// abertos em salas diferentes ao mesmo tempo.
import { create } from "zustand";
import type { PessoaDoCanal } from "@/types/signaling";

interface EstadoDasPessoas {
  /** Por código de sala: a última lista recebida. */
  listas: Record<string, PessoaDoCanal[]>;
  /** Salas cuja resposta ainda não chegou. */
  carregando: Record<string, boolean>;
  erro: Record<string, string | null>;

  /** Marca o pedido em andamento (a store não fala com o socket). */
  carregar: (code: string) => void;
  /** Resposta do servidor, inclusive as atualizações de presença. */
  aplicar: (code: string, pessoas: PessoaDoCanal[], erro?: string | null) => void;
  /** A sala sumiu: nada para mostrar. */
  esquecer: (code: string) => void;
  /** Fim de sessão: a próxima pessoa não vê a lista de quem saiu. */
  limpar: () => void;
}

export const usePessoas = create<EstadoDasPessoas>((set) => ({
  listas: {},
  carregando: {},
  erro: {},

  carregar: (code) =>
    set((estado) => ({
      carregando: { ...estado.carregando, [code]: true },
      erro: { ...estado.erro, [code]: null },
    })),

  aplicar: (code, pessoas, erro = null) =>
    set((estado) => ({
      listas: { ...estado.listas, [code]: pessoas },
      carregando: { ...estado.carregando, [code]: false },
      erro: { ...estado.erro, [code]: erro },
    })),

  esquecer: (code) =>
    set((estado) => {
      const listas = { ...estado.listas };
      const carregando = { ...estado.carregando };
      const erro = { ...estado.erro };
      delete listas[code];
      delete carregando[code];
      delete erro[code];
      return { listas, carregando, erro };
    }),

  limpar: () => set({ listas: {}, carregando: {}, erro: {} }),
}));

/** Quantas pessoas da lista estão online agora. */
export const quantasOnline = (pessoas: PessoaDoCanal[] | undefined): number =>
  (pessoas ?? []).filter((pessoa) => pessoa.online).length;
