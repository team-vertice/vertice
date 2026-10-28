// Call status the screen shows. What changes in audio frequency stays
// Outside of here, in lib/ — store only stores what causes rendering.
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
  /**
 * "local" = accounts in memory; "server" = JWT, Google and roles.
 */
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
  /**
 * Open text room: read/write channel, without joining the call.
 */
  salaDeTexto: Sala | null;
  participantes: Participante[];
  erroDeAutenticacao: string | null;
  /**
 * Entering remembered name: input modal waits instead of blinking.
 */
  entrandoSozinho: boolean;
  /**
 * Room that asked for a password, waiting for what the person will type.
 */
  salaPedindoSenha: { codigo: string; tentativaErrada: boolean; texto?: boolean } | null;
  /**
 * Incompatible server: reconnecting is no use, just changing the address.
 */
  incompatibilidade: string | null;
  /**
 * Round trip time to the server, in milliseconds.
 */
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

  definirSessao: (meuId, name, account, perfil) =>
    set((state) => ({
      meuId,
      nome: name,
      conta: account,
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
    set((state) => ({
      perfil,
      // The name the interface uses (`@`, "my message") is the display name, and
      // he may have changed now: the new profile is the source of truth.
      ...(perfil?.id
        ? { nome: perfil.exibicao ?? perfil.usuario }
        : { nome: state.nome }),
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
  definirSalas: (rooms) => set({ salas: rooms }),
  definirSala: (room) => set({ sala: room }),
  definirSalaDeTexto: (salaDeTexto) => set({ salaDeTexto }),
  sincronizarParticipantes: (participantes) => set({ participantes }),
  alterarParticipante: (id, mudanca) =>
    set((state) => ({
      participantes: state.participantes.map((item) =>
        item.id === id ? { ...item, ...mudanca } : item,
      ),
    })),
  removerParticipante: (id) =>
    set((state) => ({
      participantes: state.participantes.filter((item) => item.id !== id),
    })),
  definirErroDeAutenticacao: (erroDeAutenticacao) =>
    set({ erroDeAutenticacao, entrandoSozinho: false }),
  pedirSenhaDaSala: (codigo, tentativaErrada, texto = false) =>
    set({ salaPedindoSenha: { codigo, tentativaErrada, texto } }),
  fecharPedidoDeSenha: () => set({ salaPedindoSenha: null }),
  definirIncompatibilidade: (incompatibilidade) => set({ incompatibilidade }),
  definirLatencia: (latencia) => set({ latencia }),
}));
