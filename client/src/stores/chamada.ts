// Estado da chamada que a tela mostra. O que muda em frequência de áudio fica
// fora daqui, em lib/ — store só guarda o que provoca render.
import { create } from "zustand";
import type { Perfil } from "@/types/cargos";
import type { Participante } from "@/types/domain";
import type { Sala, SalaResumo } from "@/types/signaling";

export type SituacaoDaConexao = "conectando" | "conectado" | "reconectando" | "sem-conexao";

interface EstadoDaChamada {
  meuId: string | null;
  nome: string;
  conta: boolean;
  autenticado: boolean;
  /** "local" = contas em memória; "servidor" = JWT, Google e cargos. */
  modo: "local" | "servidor";
  perfil: Perfil | null;
  google: boolean;
  googleClientId: string | null;
  convidados: boolean;
  senhaMinima: number;
  sessaoExpirada: string | null;
  situacao: SituacaoDaConexao;
  salas: SalaResumo[];
  sala: Sala | null;
  /** Sala de texto aberta: canal de leitura/escrita, sem entrar na chamada. */
  salaDeTexto: Sala | null;
  participantes: Participante[];
  erroDeAutenticacao: string | null;
  /** Entrando com o nome lembrado: o modal de entrada espera em vez de piscar. */
  entrandoSozinho: boolean;
  /** Sala que pediu senha, esperando o que a pessoa vai digitar. */
  salaPedindoSenha: { codigo: string; tentativaErrada: boolean; texto?: boolean } | null;
  /** Servidor incompatível: reconectar não adianta, só trocar o endereço. */
  incompatibilidade: string | null;
  /** Tempo de ida e volta até o servidor, em milissegundos. */
  latencia: number | null;

  definirSessao: (id: string, nome: string, conta: boolean, perfil?: Perfil | null) => void;
  definirConfiguracaoDeAuth: (config: {
    modo: "local" | "servidor";
    google: boolean;
    googleClientId?: string;
    convidados: boolean;
    senhaMinima: number;
  }) => void;
  definirPerfil: (perfil: Perfil) => void;
  definirSessaoExpirada: (mensagem: string | null) => void;
  limparSessao: () => void;
  definirSituacao: (situacao: SituacaoDaConexao) => void;
  definirSalas: (salas: SalaResumo[]) => void;
  definirSala: (sala: Sala | null) => void;
  definirSalaDeTexto: (sala: Sala | null) => void;
  sincronizarParticipantes: (participantes: Participante[]) => void;
  alterarParticipante: (id: string, mudanca: Partial<Participante>) => void;
  removerParticipante: (id: string) => void;
  definirErroDeAutenticacao: (mensagem: string | null) => void;
  pedirSenhaDaSala: (codigo: string, tentativaErrada: boolean, texto?: boolean) => void;
  fecharPedidoDeSenha: () => void;
  definirIncompatibilidade: (motivo: string | null) => void;
  definirLatencia: (ms: number | null) => void;
}

export const useChamada = create<EstadoDaChamada>((set) => ({
  meuId: null,
  nome: "",
  conta: false,
  autenticado: false,
  modo: "local",
  perfil: null,
  google: false,
  googleClientId: null,
  convidados: true,
  senhaMinima: 4,
  sessaoExpirada: null,
  situacao: "conectando",
  salas: [],
  sala: null,
  salaDeTexto: null,
  participantes: [],
  erroDeAutenticacao: null,
  entrandoSozinho: false,
  salaPedindoSenha: null,
  incompatibilidade: null,
  latencia: null,

  definirSessao: (meuId, nome, conta, perfil) =>
    set((estado) => ({
      meuId,
      nome,
      conta,
      autenticado: true,
      erroDeAutenticacao: null,
      entrandoSozinho: false,
      sessaoExpirada: null,
      ...(perfil === undefined ? { perfil: null } : { perfil }),
    })),
  definirConfiguracaoDeAuth: ({ modo, google, googleClientId, convidados, senhaMinima }) =>
    set({
      modo,
      google,
      googleClientId: googleClientId ?? null,
      convidados,
      senhaMinima,
    }),
  definirPerfil: (perfil) =>
    set((estado) => ({
      perfil,
      // O nome que a interface usa (`@`, "minha mensagem") é o de exibição, e
      // ele pode ter mudado agora: o perfil novo é a fonte da verdade.
      ...(perfil?.id
        ? { nome: perfil.exibicao ?? perfil.usuario }
        : { nome: estado.nome }),
    })),
  definirSessaoExpirada: (sessaoExpirada) =>
    set({ sessaoExpirada, autenticado: false, perfil: null, entrandoSozinho: false }),
  limparSessao: () =>
    set({
      meuId: null,
      nome: "",
      conta: false,
      autenticado: false,
      perfil: null,
      sala: null,
      salaDeTexto: null,
      participantes: [],
      salaPedindoSenha: null,
      entrandoSozinho: false,
    }),
  definirSituacao: (situacao) => set({ situacao }),
  definirSalas: (salas) => set({ salas }),
  definirSala: (sala) => set({ sala }),
  definirSalaDeTexto: (salaDeTexto) => set({ salaDeTexto }),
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
  pedirSenhaDaSala: (codigo, tentativaErrada, texto = false) =>
    set({ salaPedindoSenha: { codigo, tentativaErrada, texto } }),
  fecharPedidoDeSenha: () => set({ salaPedindoSenha: null }),
  definirIncompatibilidade: (incompatibilidade) => set({ incompatibilidade }),
  definirLatencia: (latencia) => set({ latencia }),
}));
