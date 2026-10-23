// Estado da tela de permissões de uma sala. Quem fala com o servidor é
// lib/salas; aqui só se junta o que chega e o alvo selecionado.
import { create } from "zustand";
import {
  PERMISSOES_DE_SALA,
  type Cargo,
  type PermissaoDeSala,
  type PermissoesDaSala,
  type ValorDePermissao,
} from "@/types/cargos";
import type { MembroDeSala } from "@/types/signaling";

interface EstadoDasPermissoes {
  /** Sala aberta na tela; null = fechada. */
  code: string | null;
  /** Sala padrão (Pátio, Estúdio, Varanda): não pode ser apagada. */
  permanente: boolean;
  carregando: boolean;
  salvando: boolean;
  erro: string | null;
  permissoes: PermissoesDaSala;
  catalogo: { chave: PermissaoDeSala; rotulo: string; descricao: string }[];
  cargos: Cargo[];
  membros: MembroDeSala[];

  abrir: (code: string) => void;
  fechar: () => void;
  aplicar: (dados: {
    code: string;
    permanente?: boolean;
    permissoes: PermissoesDaSala;
    catalogo?: { chave: PermissaoDeSala; rotulo: string; descricao: string }[];
    cargos: Cargo[];
    membros: MembroDeSala[];
  }) => void;
  definirSalvando: (salvando: boolean) => void;
  definirErro: (erro: string | null) => void;
}

export const usePermissoesDeSala = create<EstadoDasPermissoes>((set) => ({
  code: null,
  permanente: false,
  carregando: false,
  salvando: false,
  erro: null,
  permissoes: {},
  catalogo: PERMISSOES_DE_SALA,
  cargos: [],
  membros: [],

  abrir: (code) =>
    set({
      code,
      permanente: false,
      carregando: true,
      salvando: false,
      erro: null,
      permissoes: {},
      cargos: [],
      membros: [],
    }),
  fechar: () =>
    set({
      code: null,
      permanente: false,
      carregando: false,
      salvando: false,
      erro: null,
      permissoes: {},
      cargos: [],
      membros: [],
    }),
  aplicar: ({ code, permanente, permissoes, catalogo, cargos, membros }) =>
    set((estado) => {
      // Resposta de outra sala (tela trocada ou fechada) não sobrescreve nada.
      if (estado.code !== code) return estado;
      return {
        permanente: Boolean(permanente),
        carregando: false,
        salvando: false,
        erro: null,
        permissoes: permissoes ?? {},
        catalogo: catalogo?.length ? catalogo : estado.catalogo,
        cargos,
        membros,
      };
    }),
  definirSalvando: (salvando) => set({ salvando }),
  definirErro: (erro) => set({ erro, carregando: false, salvando: false }),
}));

/** Exceção crua do alvo: "permitir" | "negar" | undefined (herda). */
export const valorDaExcecao = (
  permissoes: PermissoesDaSala,
  alvo: string,
  chave: PermissaoDeSala,
): ValorDePermissao | undefined => permissoes?.[alvo]?.[chave];
