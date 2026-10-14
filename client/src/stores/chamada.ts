// Estado da chamada que a tela mostra. O que muda em frequência de áudio fica
// fora daqui, em lib/ — store só guarda o que provoca render.
import { create } from "zustand";
import type { Participante } from "@/types/domain";
import type { Sala, SalaResumo } from "@/types/signaling";

export type SituacaoDaConexao = "conectando" | "conectado" | "reconectando" | "sem-conexao";

interface EstadoDaChamada {
  meuId: string | null;
  nome: string;
  conta: boolean;
  autenticado: boolean;
  situacao: SituacaoDaConexao;
  salas: SalaResumo[];
  sala: Sala | null;
  participantes: Participante[];
  erroDeAutenticacao: string | null;
  /** Entrando com o nome lembrado: o modal de entrada espera em vez de piscar. */
  entrandoSozinho: boolean;
  /** Sala que pediu senha, esperando o que a pessoa vai digitar. */
  salaPedindoSenha: { codigo: string; tentativaErrada: boolean } | null;
  /** Servidor incompatível: reconectar não adianta, só trocar o endereço. */
  incompatibilidade: string | null;
  /** Tempo de ida e volta até o servidor, em milissegundos. */
  latencia: number | null;

  definirSessao: (id: string, nome: string, conta: boolean) => void;
  definirSituacao: (situacao: SituacaoDaConexao) => void;
  definirSalas: (salas: SalaResumo[]) => void;
  definirSala: (sala: Sala | null) => void;
  sincronizarParticipantes: (participantes: Participante[]) => void;
  alterarParticipante: (id: string, mudanca: Partial<Participante>) => void;
  removerParticipante: (id: string) => void;
  definirErroDeAutenticacao: (mensagem: string | null) => void;
  pedirSenhaDaSala: (codigo: string, tentativaErrada: boolean) => void;
  fecharPedidoDeSenha: () => void;
  definirIncompatibilidade: (motivo: string | null) => void;
  definirLatencia: (ms: number | null) => void;
}

export const useChamada = create<EstadoDaChamada>((set) => ({
  meuId: null,
  nome: "",
  conta: false,
  autenticado: false,
  situacao: "conectando",
  salas: [],
  sala: null,
  participantes: [],
  erroDeAutenticacao: null,
  entrandoSozinho: false,
  salaPedindoSenha: null,
  incompatibilidade: null,
  latencia: null,

  definirSessao: (meuId, nome, conta) =>
    set({ meuId, nome, conta, autenticado: true, erroDeAutenticacao: null, entrandoSozinho: false }),
  definirSituacao: (situacao) => set({ situacao }),
  definirSalas: (salas) => set({ salas }),
  definirSala: (sala) => set({ sala }),
  sincronizarParticipantes: (participantes) => set({ participantes }),
  alterarParticipante: (id, mudanca) =>
    set((estado) => ({
      participantes: estado.participantes.map((item) =>
        item.id === id ? { ...item, ...mudanca } : item,
      ),
    })),
  removerParticipante: (id) =>
    set((estado) => ({
      participantes: estado.participantes.filter((item) => item.id !== id),
    })),
  definirErroDeAutenticacao: (erroDeAutenticacao) =>
    set({ erroDeAutenticacao, entrandoSozinho: false }),
  pedirSenhaDaSala: (codigo, tentativaErrada) =>
    set({ salaPedindoSenha: { codigo, tentativaErrada } }),
  fecharPedidoDeSenha: () => set({ salaPedindoSenha: null }),
  definirIncompatibilidade: (incompatibilidade) => set({ incompatibilidade }),
  definirLatencia: (latencia) => set({ latencia }),
}));
