// Call status the screen shows. What changes in audio frequency stays
// Outside of here, in lib/ — store only stores what causes rendering.
import { create } from "zustand";
import { STORAGE } from "@/config";
import type { Profile } from "@/types/roles";
import type { Participant } from "@/types/domain";
import { isPresenceStatus, type PresenceStatus } from "@/types/presence";
import type { Room, RoomSummary } from "@/types/signaling-internal";
import type { RoomVpn } from "@/types/vpn";

export type ConnectionStatus = "conectando" | "conectado" | "reconectando" | "sem-conexao";

interface CallState {
  meuId: string | null;
  nome: string;
  conta: boolean;
  autenticado: boolean;
  /**
 * "local" = accounts in memory; "server" = JWT, Google and roles.
 */
  modo: "local" | "servidor";
  /**
   * Room LAN is only offered by a deployed server (accounts module). The local
   * desktop mode has no persistent identity, so the feature stays hidden.
   */
  vpnDisponivel: boolean;
  perfil: Profile | null;
  google: boolean;
  googleClientId: string | null;
  convidados: boolean;
  senhaMinima: number;
  sessaoExpirada: string | null;
  situacao: ConnectionStatus;
  salas: RoomSummary[];
  sala: Room | null;
  /**
 * Open text room: read/write channel, without joining the call.
 */
  salaDeTexto: Room | null;
  participantes: Participant[];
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
  /** Own status shown in the footer and sent to the server. */
  status: PresenceStatus;
  /** Server-side mute/deafen imposed on this account by a moderator. */
  mudoServidor: boolean;
  surdoServidor: boolean;

  definirStatus: (status: PresenceStatus) => void;
  definirModeracaoServidor: (mudanca: {
    mudo?: boolean;
    surdo?: boolean;
  }) => void;
  definirSessao: (id: string, nome: string, conta: boolean, perfil?: Profile | null) => void;
  definirConfiguracaoDeAuth: (config: {
    modo: "local" | "servidor";
    vpn?: boolean;
    google: boolean;
    googleClientId?: string;
    convidados: boolean;
    senhaMinima: number;
  }) => void;
  definirPerfil: (perfil: Profile) => void;
  definirSessaoExpirada: (mensagem: string | null) => void;
  limparSessao: () => void;
  definirSituacao: (situacao: ConnectionStatus) => void;
  definirSalas: (salas: RoomSummary[]) => void;
  definirSala: (sala: Room | null) => void;
  atualizarRedeDaSala: (code: string, vpn: RoomVpn) => void;
  definirSalaDeTexto: (sala: Room | null) => void;
  sincronizarParticipantes: (participantes: Participant[]) => void;
  alterarParticipante: (id: string, mudanca: Partial<Participant>) => void;
  removeParticipant: (id: string) => void;
  definirErroDeAutenticacao: (mensagem: string | null) => void;
  pedirSenhaDaSala: (codigo: string, tentativaErrada: boolean, texto?: boolean) => void;
  fecharPedidoDeSenha: () => void;
  definirIncompatibilidade: (motivo: string | null) => void;
  definirLatencia: (ms: number | null) => void;
}

export const useCall = create<CallState>((set) => ({
  meuId: null,
  nome: "",
  conta: false,
  autenticado: false,
  modo: "local",
  vpnDisponivel: false,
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
  status: (() => {
    const value = localStorage.getItem(STORAGE.status);
    return isPresenceStatus(value) ? value : "disponivel";
  })(),
  mudoServidor: false,
  surdoServidor: false,

  definirStatus: (status) => {
    localStorage.setItem(STORAGE.status, status);
    set({ status });
  },
  definirModeracaoServidor: (mudanca) =>
    set((state) => ({
      mudoServidor: mudanca.mudo ?? state.mudoServidor,
      surdoServidor: mudanca.surdo ?? state.surdoServidor,
    })),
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
  definirConfiguracaoDeAuth: ({
    modo,
    vpn,
    google,
    googleClientId,
    convidados,
    senhaMinima,
  }) =>
    set({
      modo,
      vpnDisponivel: Boolean(vpn),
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
        ? { nome: perfil.displayName ?? perfil.userName }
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
      mudoServidor: false,
      surdoServidor: false,
    }),
  definirSituacao: (situacao) => set({ situacao }),
  definirSalas: (rooms) => set({ salas: rooms }),
  definirSala: (room) => set({ sala: room }),
  // The server broadcasts `sala:rede:estado` on every VPN connect/disconnect;
  // the open room and the sidebar entry must follow it immediately instead of
  // waiting for the next room snapshot.
  atualizarRedeDaSala: (code, vpn) =>
    set((state) => ({
      sala:
        state.sala?.code === code
          ? { ...state.sala, vpn: { ...state.sala.vpn, ...vpn } }
          : state.sala,
      salas: state.salas.map((item) =>
        item.code === code ? { ...item, vpn: { ...item.vpn, ...vpn } } : item,
      ),
    })),
  definirSalaDeTexto: (salaDeTexto) => set({ salaDeTexto }),
  sincronizarParticipantes: (participantes) => set({ participantes }),
  alterarParticipante: (id, mudanca) =>
    set((state) => ({
      participantes: state.participantes.map((item) =>
        item.id === id ? { ...item, ...mudanca } : item,
      ),
    })),
  removeParticipant: (id) =>
    set((state) => ({
      participantes: state.participantes.filter((item) => item.id !== id),
    })),
  definirErroDeAutenticacao: (erroDeAutenticacao) =>
    set({ erroDeAutenticacao, entrandoSozinho: false }),
  pedirSenhaDaSala: (codigo, tentativaErrada, text = false) =>
    set({ salaPedindoSenha: { codigo, tentativaErrada, texto: text } }),
  fecharPedidoDeSenha: () => set({ salaPedindoSenha: null }),
  definirIncompatibilidade: (incompatibilidade) => set({ incompatibilidade }),
  definirLatencia: (latencia) => set({ latencia }),
}));
