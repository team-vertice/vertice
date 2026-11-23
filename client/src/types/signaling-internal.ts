import type { RoomVpn, VpnCredentials } from "./vpn";

// Signage contracts. Union discriminated against on purpose: failing to treat
// a message becomes a compilation error, and it was exactly there (message
// unexpected, divergent state) that several bugs were born from the previous client.
import type { Language } from "@/i18n/languages";
import type { BotButton, Effect } from "./domain";
import type { PresenceStatus } from "./presence";
import type {
  Cargo,
  CargoResumido,
  MembroDoServidor,
  Perfil,
  RoomPermission,
  RoomPermissionCategory,
  PermissoesDaSala,
  PermissionValue,
} from "./roles";
import type {
  ChatMessageToServer,
  ChatMessageFromServer,
} from "./chat";

/**
 * Who is in a room, as the sidebar shows.
 */
export interface ListParticipant {
  id: string;
  name: string;
  avatar?: string | null;
  avatarMime?: string | null;
  /** Presence shown next to the name in the room list. */
  status?: PresenceStatus;
  account: boolean;
  muted: boolean;
  screenSharing: boolean;
  deafened: boolean;
  /** Camera is on; the stage card shows the video and only the name. */
  camera?: boolean;
  /**
 * Higher role, just for the etiquette; null on local/guest server.
 */
  cargo?: CargoResumido | null;
  cargos?: CargoResumido[];
  /**
 * It's a bot (server/bots/): it shows the badge BOT.
 */
  bot?: boolean;
  /** Account id, when the participant has an account. */
  contaId?: string | null;
  /** Login (or guest name); this is the "tag" used by tag bans. */
  usuario?: string;
  /** Muted/deafened by a moderator, not by the person. */
  serverMuted?: boolean;
  serverDeafened?: boolean;
  /** Connected to the room's virtual LAN. */
  vpn?: boolean;
  vpnIp?: string | null;
}

export interface RoomSummary {
  code: string;
  name: string;
  description: string;
  icon: string;
  /**
 * "text": the chat takes center stage instead of the call.
 */
  tipo?: "voz" | "texto";
  count: number;
  vpn?: RoomVpn;
  podeGerenciarRede?: boolean;
  /**
 * Only this is public; the password never leaves the server.
 */
  protegida?: boolean;
  /**
 * Empty in rooms with password: only the quantity there is public.
 */
  participantes?: ListParticipant[];
  /**
 * Server-resolved for this socket: composer depends on this.
 */
  podeConversar?: boolean;
  podeAnexar?: boolean;
  podeLer?: boolean;
  podeFalar?: boolean;
  podeCamera?: boolean;
  podeTela?: boolean;
  podeEfeitos?: boolean;
  /** Can delete other people's messages in this room. */
  podeApagar?: boolean;
  podeFixar?: boolean;
  /**
 * Room owner, Administrator or `gerenciar_salas`.
 */
  gerenciar?: boolean;
}

export interface Room {
  code: string;
  name: string;
  description: string;
  icon: string;
  tipo?: "voz" | "texto";
  protegida?: boolean;
  vpn?: RoomVpn;
  podeGerenciarRede?: boolean;
  podeConversar?: boolean;
  podeAnexar?: boolean;
  podeLer?: boolean;
  podeFalar?: boolean;
  podeCamera?: boolean;
  podeTela?: boolean;
  podeEfeitos?: boolean;
  podeApagar?: boolean;
  podeFixar?: boolean;
  gerenciar?: boolean;
}

/**
 * Target of the permissions screen: an already registered account.
 */
export interface RoomMember {
  contaId: string;
  usuario: string;
  dono: boolean;
}

/**
 * A group of rooms in the sidebar, as you go back and forth across the server.
 */
export interface RoomGroup {
  id: string;
  nome: string;
  /**
 * Codes in the order they appear; mixes voice rooms and channels.
 */
  salas: string[];
  /**
 * Group exceptions (same room format). It only comes to those who can
 * organize, and disappears when the group has none.
 */
  permissoes?: PermissoesDaSala;
}

export interface RoomLayout {
  grupos: RoomGroup[];
  /**
 * Rooms outside any group ("No Group").
 */
  soltas: string[];
}

/**
 * Who sees a channel. It comes ready from the server: `online` is to have a socket
 * open now; `visitante` is the one who entered without an account; `cargo` is just the label.
 */
export interface ChannelPerson {
  /**
 * Absent in the guest, who does not have an account.
 */
  contaId?: string | null;
  /**
 * Account login (or guest name).
 */
  usuario: string;
  /**
 * Display name: this is what the list shows and what you type after the `@`.
 */
  exibicao?: string;
  dono?: boolean;
  cargo?: CargoResumido | null;
  cargos?: CargoResumido[];
  avatar?: string | null;
  avatarMime?: string | null;
  online: boolean;
  /** Null when offline; "invisivel" appears in the offline group. */
  status?: PresenceStatus | null;
  visitante?: boolean;
  /**
 * It's a bot (server/bots/), not a person: the list shows the badge BOT.
 */
  bot?: boolean;
  serverMuted?: boolean;
  serverDeafened?: boolean;
}

/**
 * Command that a bot announced — composer autocomplete uses this.
 */
export interface BotCommand {
  nome: string;
  descricao?: string;
}

/**
 * A bot that writes to the channel, with the prefix and what it announces.
 */
export interface BotWithCommands {
  id: string;
  usuario: string;
  exibicao?: string;
  /**
   * Channel prefix (`!`); `null` = channel without prefix, without autocomplete.
   * The English contract calls it `prefix`.
   */
  prefix?: string | null;
  /** @deprecated Old field name; still sent by older servers. */
  prefixo?: string | null;
  comandos: BotCommand[];
}

export interface RemotePeer {
  id: string;
  name: string;
  avatar?: string | null;
  avatarMime?: string | null;
  status?: PresenceStatus;
  account: boolean;
  muted: boolean;
  screenSharing: boolean;
  deafened?: boolean;
  /** Camera is on; the stage card shows the video and only the name. */
  camera?: boolean;
  cargo?: CargoResumido | null;
  cargos?: CargoResumido[];
  /**
 * It's a bot (server/bots/): it shows the badge BOT.
 */
  bot?: boolean;
  /**
 * Card buttons, announced by the bot at the gateway.
 */
  botoes?: BotButton[];
  contaId?: string | null;
  usuario?: string;
  serverMuted?: boolean;
  serverDeafened?: boolean;
  vpn?: boolean;
  vpnIp?: string | null;
}

export type WebRTCSignal =
  | { type: "offer"; description: RTCSessionDescriptionInit }
  | { type: "answer"; description: RTCSessionDescriptionInit }
  | { type: "candidate"; candidate: RTCIceCandidateInit };

export type ServerMessage =
  | { type: "session"; id: string; token?: string }
  | { type: "ice-config"; servers: RTCIceServer[] }
  | { type: "vertice"; protocolo: number; versao: string }
  | { type: "eco"; t: number }
  | { type: "incompativel"; message: string; protocolo: number; versao: string }
  | { type: "rooms"; rooms: RoomSummary[] }
  | {
      type: "auth-config";
      modo: "local" | "servidor";
      /** Room LAN is only offered by a deployed server. */
      vpn: boolean;
      registro: "aberto" | "fechado";
      senhaMinima: number;
      cargos: boolean;
      convidados: boolean;
      google: boolean;
      googleClientId?: string;
      expiracaoAcessoMs: number;
      expiracaoRefreshMs: number;
      expiracaoConvidadoMs?: number;
      /**
 * Days between username changes; 0 = can always change.
 */
      trocaDeUsuarioDias?: number;
    }
  | {
      type: "auth";
      acesso: string;
      expiraEm: number;
      refresh?: string;
      refreshExpiraEm?: number;
      perfil: Perfil;
    }
  | { type: "authenticated"; name: string; account: boolean; perfil?: Perfil }
  | { type: "auth-error"; message: string }
  | { type: "sessao-expirada"; motivo: "expirada" | "revogada" | "reuso" }
  | { type: "google:desafio"; desafio: string }
  | { type: "deslogado" }
  | { type: "conta:perfil"; perfil: Perfil }
  | {
      type: "conta:erro";
      message: string;
      codigo?: string;
      /**
 * Which message failed (`cargo:*`, `membro:*`, `conta:*`).
 */
      origem?: string;
    }
  | { type: "cargo:lista"; cargos: Cargo[]; meuCargoMaximo: number }
  | { type: "cargo:criado" | "cargo:atualizado"; cargo: Cargo }
  | { type: "cargo:removido"; id: string }
  | { type: "membro:lista"; membros: MembroDoServidor[] }
  | { type: "membro:atualizado"; membro: MembroDoServidor }
  | { type: "room-created"; code: string; name?: string; tipo?: "voz" | "texto"; protegida?: boolean; temporaria?: boolean; vpn?: RoomVpn }
  | { type: "senha-necessaria"; code: string; tentativaErrada: boolean; texto?: boolean }
  | { type: "acesso-negado"; code: string; message: string }
  | { type: "acesso-removido"; code: string; message: string }
  | { type: "sala-apagada"; code: string; message: string }
  | {
      type: "sala:permissoes";
      code: string;
      /**
 * Standard rooms (Courtyard, Studio, Balcony) cannot be deleted.
 */
      permanente?: boolean;
      permissoes: PermissoesDaSala;
      /**
 * Is the room inheriting group exceptions? (option separately, reversible)
 */
      herdaGrupo?: boolean;
      /**
 * Group the room is in, with its exceptions; null = no group.
 */
      grupo?: { id: string; nome: string; permissoes: PermissoesDaSala } | null;
      catalogo: {
        chave: RoomPermission;
        rotulo: string;
        descricao: string;
        categoria?: RoomPermissionCategory;
      }[];
      cargos: Cargo[];
      membros: RoomMember[];
    }
  | {
      type: "sala:grupo:permissoes";
      grupoId: string;
      nome: string;
      permissoes: PermissoesDaSala;
      catalogo: {
        chave: RoomPermission;
        rotulo: string;
        descricao: string;
        categoria?: RoomPermissionCategory;
      }[];
      cargos: Cargo[];
      membros: RoomMember[];
    }
  | {
      type: "sala:erro";
      code?: string;
      message: string;
      texto?: boolean;
      /** The error belongs to the room's virtual LAN. */
      rede?: boolean;
    }
  | {
      type: "sala:pessoas";
      code: string;
      /**
 * Who can view the channel, online first.
 */
      pessoas: ChannelPerson[];
      /**
 * Only when the server was unable to assemble the list.
 */
      erro?: string;
    }
  | {
      type: "sala:comandos";
      code: string;
      /**
 * Bots that write to the channel and are connected now.
 */
      bots: BotWithCommands[];
    }
  | {
      /**
 * Response to clicking a button on a bot card.
 */
      type: "bot:acao:resultado";
      bot: string;
      sala: string;
      action: string;
      ok: boolean;
      /**
 * Why didn't it work (bot down, action he doesn't have...).
 */
      erro?: string;
    }
  | {
      type: "sala:grupos";
      /**
 * `null` = the server has no groups yet; the client assembles the layout.
 */
      layout: RoomLayout | null;
      /**
 * Only the Owner/Administrator organizes the groups.
 */
      podeEditar: boolean;
    }
  | { type: "room-joined"; room: Room; peers: RemotePeer[]; movido?: boolean }
  | {
      type: "sala:rede:estado";
      code: string;
      ativo: boolean;
      capacidade: number;
      provider?: string;
      networkId?: string;
      conectados?: number;
    }
  | ({ type: "sala:rede:credenciais" } & VpnCredentials)
  | {
      type: "sala-aberta";
      code: string;
      name: string;
      description?: string;
      icon?: string;
      tipo: "texto";
      podeConversar?: boolean;
      podeAnexar?: boolean;
      podeLer?: boolean;
      podeFalar?: boolean;
      podeCamera?: boolean;
      podeTela?: boolean;
      podeEfeitos?: boolean;
      podeApagar?: boolean;
      podeFixar?: boolean;
      gerenciar?: boolean;
    }
  | {
      type: "retomado";
      id: string;
      token?: string;
      name: string;
      account: boolean;
      room: Room;
      peers: RemotePeer[];
      perfil?: Perfil;
    }
  | { type: "retomada-falhou" }
  | { type: "peer-joined"; peer: RemotePeer }
  | { type: "peer-updated"; peer: RemotePeer }
  | { type: "peer-left"; id: string }
  | { type: "shake"; from: string }
  | { type: "efeito:lista"; efeitos: Effect[] }
  | { type: "efeito:novo"; efeito: Effect }
  | { type: "efeito:removido"; id: string }
  | { type: "efeito:tocou"; from: string; id: string; icone: string; texto: string }
  | { type: "signal"; from: string; signal: WebRTCSignal }
  | { type: "membro-movido"; id: string; sala: string; nome: string }
  | { type: "moderacao:estado"; mudo: boolean; surdo: boolean }
  | {
      type: "moderacao:resultado";
      acao: "banir" | "mutar" | "ensurdecer";
      ok: boolean;
      alvo?: string;
      alvoTipo?: "ip" | "tag";
      valor?: boolean;
      erro?: string;
      removidas?: number;
      efeitos?: number;
    }
  | { type: "ping" }
  | { type: "error"; message: string }
  | ChatMessageFromServer;

export type ClientMessage =
  | { type: "guest"; name: string }
  | { type: "register" | "login"; username: string; password: string }
  | { type: "autenticar"; token: string }
  | { type: "renovar"; refresh: string }
  | { type: "google:desafio"; nonce?: string }
  | { type: "login:google"; credencial: string; desafio: string }
  | { type: "logout" }
  | { type: "conta:exibicao"; exibicao: string }
  | { type: "conta:usuario"; usuario: string; senha: string }
  | { type: "conta:idioma"; idioma: Language }
  | { type: "cargo:listar" }
  | { type: "cargo:criar"; nome: string; cor: string; permissoes: string[] }
  | {
      type: "cargo:editar";
      id: string;
      nome?: string;
      cor?: string;
      permissoes?: string[];
    }
  | { type: "cargo:remover"; id: string }
  | { type: "cargo:reordenar"; ids: string[] }
  | { type: "membro:listar" }
  | { type: "membro:cargos"; contaId: string }
  | { type: "membro:atribuir"; contaId: string; cargoId: string }
  | { type: "membro:retirar"; contaId: string; cargoId: string }
  | { type: "retomar"; token: string }
  | { type: "cliente"; protocolo: number; versao: string; wire?: "en" }
  | { type: "eco"; t: number }
  | { type: "create-room"; code?: string; name?: string; kind?: "voz" | "texto"; password?: string; temporary?: boolean; vpn?: { ativo: boolean; capacidade: number } }
  | { type: "join-room"; code: string; password?: string }
  | { type: "sala:permissoes"; code: string }
  | { type: "sala:deleteMessage"; code: string }
  | { type: "sala:abrir"; code: string; password?: string }
  | { type: "sala:pessoas"; code: string }
  | { type: "pessoas:servidor" }
  | { type: "sala:comandos"; code: string }
  | { type: "bot:acao"; bot: string; sala: string; action: string }
  | { type: "sala:grupos" }
  | { type: "sala:grupos:salvar"; layout: RoomLayout }
  | {
      type: "sala:permissao";
      code: string;
      alvo: string;
      chave: RoomPermission;
      /**
 * null = return to inherit.
 */
      valor: PermissionValue | null;
    }
  | {
      type: "sala:grupo:permissoes";
      grupoId: string;
    }
  | {
      type: "sala:grupo:permissao";
      grupoId: string;
      alvo: string;
      chave: RoomPermission;
      /**
 * null = return to inherit.
 */
      valor: PermissionValue | null;
    }
  | {
      type: "sala:rede:definir";
      code: string;
      ativo: boolean;
      capacidade: number;
    }
  | { type: "sala:rede:entrar"; code: string }
  | { type: "sala:rede:conexao"; code: string; conectado: boolean }
  | {
      type: "sala:herdar";
      code: string;
      /**
 * Turn on/off group inheritance. Reversible at any time.
 */
      herdar: boolean;
    }
  | { type: "mover-membro"; para: string; sala: string }
  | {
      type: "moderacao:usuario";
      acao: "banir" | "mutar" | "ensurdecer";
      alvo: { id?: string; contaId?: string; nome?: string; tag?: string };
      alvoTipo?: "ip" | "tag";
      valor?: boolean;
      motivo?: string;
    }
  | { type: "leave-room" }
  | {
      type: "presence";
      muted: boolean;
      screenSharing: boolean;
      deafened: boolean;
      camera?: boolean;
    }
  | { type: "status"; status: PresenceStatus }
  | { type: "signal"; to: string; signal: WebRTCSignal }
  | { type: "shake"; to?: string }
  | { type: "efeito:listar" }
  | { type: "efeito:tocar"; id: string }
  | { type: "efeito:remover"; id: string }
  | { type: "pong" }
  | ChatMessageToServer;
