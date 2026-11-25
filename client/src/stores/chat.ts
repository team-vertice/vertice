// Chat status of the current room: what causes the drawer to yield. Who talks to
// server is lib/chat; here only what arrives gathers.
import { create } from "zustand";
import { STORAGE } from "@/config";
import type {
  ChatMessage,
  ChatMessageFromServer,
  DeletedChatMessage,
  LinkPreview,
} from "@/types/chat";

/**
 * "people" lists who sees the room; Only the drawer has this flap.
 */
export type ChatTab = "mensagens" | "fixados" | "pessoas";
/**
 * Edge of the screen where the button sticks — and where the drawer opens.
 */
export type ChatSide = "esquerda" | "direita" | "topo" | "baixo";
const SIDES = ["esquerda", "direita", "topo", "baixo"];

const DEFAULT_POSITION = { lado: "direita" as ChatSide, posicao: 0.82 };
const pin = (value: number) => Math.min(1, Math.max(0, value));

function readPosition(): { lado: ChatSide; posicao: number } {
  try {
    const storedMessage = JSON.parse(localStorage.getItem(STORAGE.chatPosition) ?? "null");
    if (storedMessage && SIDES.includes(storedMessage.lado))
      return {
        lado: storedMessage.lado,
        // `altura` was the name when there was only left and right.
        posicao: pin(Number(storedMessage.posicao ?? storedMessage.altura) || 0),
      };
  } catch {
    /*
 * damaged or without access: the default remains
 */
  }
  return { ...DEFAULT_POSITION };
}

/**
 * A sending in progress — disappears when the actual message arrives.
 */
export interface PendingMessage {
  idLocal: string;
  rotulo: string;
  progresso: number | null;
  erro: string | null;
}

type ChatHistory = Extract<ChatMessageFromServer, { type: "chat:historico" }>;

interface ChatState {
  aberto: boolean;
  aba: ChatTab;
  sala: string | null;
  /**
 * From oldest to newest.
 */
  mensagens: (ChatMessage | DeletedChatMessage)[];
  /**
 * Most recently pinned first. It may have items outside the loaded page.
 */
  fixados: ChatMessage[];
  temMais: boolean;
  carregando: boolean;
  pendentes: PendingMessage[];
  naoLidas: number;
  aviso: string | null;
  lado: ChatSide;
  /**
 * Where the button is along the edge, from 0 to 1 (top to bottom
 *  sides, from left to right at the top and bottom).
 */
  posicao: number;
  /**
 * Chat in a separate window, outside the app.
 */
  destacado: boolean;
  /**
 * Chatting in a room without being on the call.
 */
  deFora: boolean;
  espiarSala: (sala: string) => void;
  /**
 * Message whose image is open in the viewer.
 */
  imagemAberta: string | null;
  abrirImagem: (id: string | null) => void;

  posicionar: (lado: ChatSide, posicao: number) => void;
  destacar: () => void;
  recolher: () => void;
  abrir: () => void;
  fechar: () => void;
  alternar: () => void;
  escolherAba: (aba: ChatTab) => void;
  entrarNaSala: (sala: string | null) => void;
  definirCarregando: (carregando: boolean) => void;
  aplicarHistorico: (historico: ChatHistory) => void;
  receber: (
    mensagem: ChatMessage,
    origem: { idLocal?: string; deOutraPessoa: boolean },
  ) => void;
  aplicarFixacao: (mensagem: ChatMessage) => void;
  aplicarExclusao: (mensagem: DeletedChatMessage) => void;
  aplicarPrevia: (id: string, previa: LinkPreview) => void;
  remover: (ids: string[]) => void;
  adicionarPendente: (idLocal: string, rotulo: string) => void;
  progredir: (idLocal: string, progresso: number) => void;
  falhar: (idLocal: string, erro: string) => void;
  descartarPendente: (idLocal: string) => void;
  definirAviso: (aviso: string | null) => void;
}

const byCreation = (
  a: ChatMessage | DeletedChatMessage,
  b: ChatMessage | DeletedChatMessage,
) => a.criadaEm - b.criadaEm || a.id.localeCompare(b.id);
const byPin = (a: ChatMessage, b: ChatMessage) =>
  (b.fixadaEm ?? 0) - (a.fixadaEm ?? 0);

function merge(
  currentMessages: (ChatMessage | DeletedChatMessage)[],
  incoming: (ChatMessage | DeletedChatMessage)[],
): (ChatMessage | DeletedChatMessage)[] {
  const byId = new Map(currentMessages.map((m) => [m.id, m]));
  for (const newItem of incoming) byId.set(newItem.id, newItem);
  return [...byId.values()].sort(byCreation);
}

export const useChat = create<ChatState>((set) => ({
  aberto: false,
  aba: "mensagens",
  sala: null,
  mensagens: [],
  fixados: [],
  temMais: false,
  carregando: false,
  pendentes: [],
  naoLidas: 0,
  aviso: null,
  ...readPosition(),
  destacado: false,
  imagemAberta: null,
  deFora: false,
  abrirImagem: (openImage) => set({ imagemAberta: openImage }),

  // The drawer starts to show the room being spied on; `aberto` because whoever asked for it wants to see it.
  espiarSala: (room) =>
    set({
      sala: room,
      deFora: true,
      aberto: true,
      aba: "mensagens",
      imagemAberta: null,
      mensagens: [],
      fixados: [],
      temMais: false,
      carregando: true,
      pendentes: [],
      naoLidas: 0,
      aviso: null,
    }),

  posicionar: (side, position) => {
    const choice = { lado: side, posicao: pin(position) };
    try {
      localStorage.setItem(STORAGE.chatPosition, JSON.stringify(choice));
    } catch {
      /*
 * private mode: valid only in this session
 */
    }
    set(choice);
  },
  // Highlighted counts as open: the window is in view, nothing remains unread.
  destacar: () => set({ destacado: true, aberto: true, naoLidas: 0 }),
  recolher: () => set((state) => (state.destacado ? { destacado: false, aberto: true } : {})),
  abrir: () => set({ aberto: true, naoLidas: 0 }),
  fechar: () => set({ aberto: false }),
  alternar: () =>
    set((state) => (state.aberto ? { aberto: false } : { aberto: true, naoLidas: 0 })),
  escolherAba: (aba) => set({ aba }),

  entrarNaSala: (room) =>
    set((state) => ({
      sala: room,
      deFora: false,
      // There is no chat outside the room — not even in the highlighted window.
      destacado: room ? state.destacado : false,
      imagemAberta: null,
      mensagens: [],
      fixados: [],
      temMais: false,
      carregando: Boolean(room),
      pendentes: [],
      naoLidas: 0,
      aviso: null,
    })),

  definirCarregando: (loading) => set({ carregando: loading }),

  aplicarHistorico: (history) =>
    set((state) => {
      // Response from a room that has already been left behind.
      if (history.sala !== state.sala) return {};
      return {
        mensagens: merge(state.mensagens, history.mensagens),
        // The first page has the complete list of pinned items; the following ones, nothing.
        fixados: history.antesDe ? state.fixados : [...history.fixados].sort(byPin),
        temMais: history.temMais,
        carregando: false,
      };
    }),

  receber: (message, { idLocal, deOutraPessoa: fromOtherPerson }) =>
    set((state) => ({
      mensagens: merge(state.mensagens, [message]),
      pendentes: idLocal
        ? state.pendentes.filter((p) => p.idLocal !== idLocal)
        : state.pendentes,
      naoLidas: !state.aberto && fromOtherPerson ? state.naoLidas + 1 : state.naoLidas,
    })),

  aplicarFixacao: (message) =>
    set((state) => {
      const others = state.fixados.filter((m) => m.id !== message.id);
      return {
        mensagens: state.mensagens.map((m) => (m.id === message.id ? message : m)),
        fixados: message.fixadaEm ? [message, ...others].sort(byPin) : others,
      };
    }),

  aplicarExclusao: (message) =>
    set((state) => ({
      mensagens: state.mensagens.map((m) => (m.id === message.id ? message : m)),
      fixados: state.fixados.filter((m) => m.id !== message.id),
      imagemAberta: state.imagemAberta === message.id ? null : state.imagemAberta,
    })),

  aplicarPrevia: (id, preview) =>
    set((state) => ({
      mensagens: state.mensagens.map((m) => (m.id === id ? { ...m, previa: preview } : m)),
      fixados: state.fixados.map((m) => (m.id === id ? { ...m, previa: preview } : m)),
    })),

  remover: (ids) =>
    set((state) => {
      const fora = new Set(ids);
      return {
        mensagens: state.mensagens.filter((m) => !fora.has(m.id)),
        fixados: state.fixados.filter((m) => !fora.has(m.id)),
      };
    }),

  adicionarPendente: (idLocal, label) =>
    set((state) => ({
      pendentes: [...state.pendentes, { idLocal, rotulo: label, progresso: null, erro: null }],
    })),
  progredir: (idLocal, progress) =>
    set((state) => ({
      pendentes: state.pendentes.map((p) => (p.idLocal === idLocal ? { ...p, progresso: progress } : p)),
    })),
  falhar: (idLocal, error) =>
    set((state) => ({
      pendentes: state.pendentes.map((p) => (p.idLocal === idLocal ? { ...p, erro: error } : p)),
    })),
  descartarPendente: (idLocal) =>
    set((state) => ({ pendentes: state.pendentes.filter((p) => p.idLocal !== idLocal) })),
  definirAviso: (notice) => set({ aviso: notice }),
}));
