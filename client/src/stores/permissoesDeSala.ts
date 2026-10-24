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
  /** O que está aberto na tela: uma sala ou um grupo; null = fechada. */
  alvo: AlvoDePermissoes | null;
  /** Sala padrão (Pátio, Estúdio, Varanda): não pode ser apagada. */
  permanente: boolean;
  /** A sala herda as exceções do grupo dela? (grupo: sempre false) */
  herdaGrupo: boolean;
  /** Grupo da sala aberta — é o que o interruptor de herança oferece. */
  grupo: GrupoDaSala | null;
  carregando: boolean;
  salvando: boolean;
  erro: string | null;
  permissoes: PermissoesDaSala;
  catalogo: { chave: PermissaoDeSala; rotulo: string; descricao: string }[];
  cargos: Cargo[];
  membros: MembroDeSala[];

  abrir: (alvo: AlvoDePermissoes) => void;
  fechar: () => void;
  aplicar: (dados: {
    alvo: AlvoDePermissoes;
    permanente?: boolean;
    herdaGrupo?: boolean;
    grupo?: GrupoDaSala | null;
    permissoes: PermissoesDaSala;
    catalogo?: { chave: PermissaoDeSala; rotulo: string; descricao: string }[];
    cargos: Cargo[];
    membros: MembroDeSala[];
  }) => void;
  definirSalvando: (salvando: boolean) => void;
  definirErro: (erro: string | null) => void;
}

/** Identidade do que está aberto: sala (código) ou grupo (id + nome). */
export interface AlvoDePermissoes {
  tipo: "sala" | "grupo";
  id: string;
  /** Nome do grupo; a sala é conhecida pelo código. */
  nome?: string;
}

export interface GrupoDaSala {
  id: string;
  nome: string;
  permissoes: PermissoesDaSala;
}

const VAZIO = {
  permanente: false,
  herdaGrupo: false,
  grupo: null,
  carregando: false,
  salvando: false,
  erro: null,
  permissoes: {} as PermissoesDaSala,
  cargos: [] as Cargo[],
  membros: [] as MembroDeSala[],
};

export const usePermissoesDeSala = create<EstadoDasPermissoes>((set) => ({
  alvo: null,
  catalogo: PERMISSOES_DE_SALA,
  ...VAZIO,

  abrir: (alvo) => set({ alvo, catalogo: PERMISSOES_DE_SALA, ...VAZIO, carregando: true }),
  fechar: () => set({ alvo: null, ...VAZIO }),
  aplicar: ({ alvo, permanente, herdaGrupo, grupo, permissoes, catalogo, cargos, membros }) =>
    set((estado) => {
      // Resposta de outro alvo (tela trocada ou fechada) não sobrescreve nada.
      if (!estado.alvo || estado.alvo.tipo !== alvo.tipo || estado.alvo.id !== alvo.id)
        return estado;
      return {
        permanente: Boolean(permanente),
        herdaGrupo: Boolean(herdaGrupo),
        grupo: grupo ?? null,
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
