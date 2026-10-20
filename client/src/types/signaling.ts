// Contratos da sinalização. União discriminada de propósito: deixar de tratar
// uma mensagem passa a ser erro de compilação, e foi exatamente aí (mensagem
// inesperada, estado divergente) que nasceram vários bugs do cliente anterior.
import type { Efeito } from "./domain";
import type {
  MensagemDoChatParaOServidor,
  MensagemDoChatVindaDoServidor,
} from "./chat";

/** Quem está numa sala, como a barra lateral mostra. */
export interface ParticipanteDaLista {
  id: string;
  name: string;
  account: boolean;
  muted: boolean;
  screenSharing: boolean;
  deafened: boolean;
}

export interface SalaResumo {
  code: string;
  name: string;
  description: string;
  icon: string;
  count: number;
  /** Só isto é público; a senha nunca sai do servidor. */
  protegida?: boolean;
  /** Vazio nas salas com senha: ali só a quantidade é pública. */
  participantes?: ParticipanteDaLista[];
}

export interface Sala {
  code: string;
  name: string;
  description: string;
  icon: string;
  protegida?: boolean;
}

export interface PeerRemoto {
  id: string;
  name: string;
  account: boolean;
  muted: boolean;
  screenSharing: boolean;
  deafened?: boolean;
}

export type SinalWebRTC =
  | { type: "offer"; description: RTCSessionDescriptionInit }
  | { type: "answer"; description: RTCSessionDescriptionInit }
  | { type: "candidate"; candidate: RTCIceCandidateInit };

export type MensagemDoServidor =
  | { type: "session"; id: string; token?: string }
  | { type: "ice-config"; servers: RTCIceServer[] }
  | { type: "vertice"; protocolo: number; versao: string }
  | { type: "eco"; t: number }
  | { type: "incompativel"; message: string; protocolo: number; versao: string }
  | { type: "rooms"; rooms: SalaResumo[] }
  | { type: "authenticated"; name: string; account: boolean }
  | { type: "auth-error"; message: string }
  | { type: "room-created"; code: string; protegida?: boolean }
  | { type: "senha-necessaria"; code: string; tentativaErrada: boolean }
  | { type: "room-joined"; room: Sala; peers: PeerRemoto[] }
  | {
      type: "retomado";
      id: string;
      token?: string;
      name: string;
      account: boolean;
      room: Sala;
      peers: PeerRemoto[];
    }
  | { type: "retomada-falhou" }
  | { type: "peer-joined"; peer: PeerRemoto }
  | { type: "peer-updated"; peer: PeerRemoto }
  | { type: "peer-left"; id: string }
  | { type: "shake"; from: string }
  | { type: "efeito:lista"; efeitos: Efeito[] }
  | { type: "efeito:novo"; efeito: Efeito }
  | { type: "efeito:removido"; id: string }
  | { type: "efeito:tocou"; from: string; id: string; icone: string; texto: string }
  | { type: "signal"; from: string; signal: SinalWebRTC }
  | { type: "ping" }
  | { type: "error"; message: string }
  | MensagemDoChatVindaDoServidor;

export type MensagemDoCliente =
  | { type: "guest"; name: string }
  | { type: "register" | "login"; username: string; password: string }
  | { type: "retomar"; token: string }
  | { type: "cliente"; protocolo: number; versao: string }
  | { type: "eco"; t: number }
  | { type: "create-room"; code?: string; password?: string }
  | { type: "join-room"; code: string; password?: string }
  | { type: "leave-room" }
  | {
      type: "presence";
      muted: boolean;
      screenSharing: boolean;
      deafened: boolean;
    }
  | { type: "signal"; to: string; signal: SinalWebRTC }
  | { type: "shake"; to?: string }
  | { type: "efeito:listar" }
  | { type: "efeito:tocar"; id: string }
  | { type: "efeito:remover"; id: string }
  | { type: "pong" }
  | MensagemDoChatParaOServidor;
