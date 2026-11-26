// Chat status of the current room: what causes the drawer to render. Whoever talks to
// the server is lib/chat; here only what arrives is gathered.
import { create } from "zustand";
import { STORAGE } from "@/config";
import type {
  ChatMessage,
  ChatMessageFromServer,
  DeletedChatMessage,
  LinkPreview,
} from "@/types/chat";

/**
 * "people" lists who sees the room; only the drawer has this tab.
 */
export type ChatTab = "messages" | "pinned" | "people";
/**
 * Edge of the screen where the button sticks — and where the drawer opens.
 */
export type ChatSide = "esquerda" | "direita" | "topo" | "baixo";
const SIDES = ["esquerda", "direita", "topo", "baixo"];
/** CSS class for each persisted side value. */
export const CHAT_SIDE_CLASS: Record<ChatSide, string> = {
  esquerda: "left",
  direita: "right",
  topo: "top",
  baixo: "bottom",
};

const DEFAULT_POSITION = { lado: "direita" as ChatSide, posicao: 0.82 };
const pin = (value: number) => Math.min(1, Math.max(0, value));

function readPosition(): { lado: ChatSide; posicao: number } {
  try {
    const storedMessage = JSON.parse(localStorage.getItem(STORAGE.chatPosition) ?? "null");
    if (storedMessage && SIDES.includes(storedMessage.lado))
      return {
        lado: storedMessage.lado,
        // `altura` was the name when there were only left and right.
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
  label: string;
  progress: number | null;
  error: string | null;
}

type ChatHistory = Extract<ChatMessageFromServer, { type: "chat:historico" }>;

interface ChatState {
  open: boolean;
  tab: ChatTab;
  room: string | null;
  /**
 * From oldest to newest.
 */
  messages: (ChatMessage | DeletedChatMessage)[];
  /**
 * Most recently pinned first. It may have items outside the loaded page.
 */
  pinned: ChatMessage[];
  hasMore: boolean;
  loading: boolean;
  pending: PendingMessage[];
  unread: number;
  notice: string | null;
  lado: ChatSide;
  /**
 * Where the button is along the edge, from 0 to 1 (top to bottom
 *  sides, from left to right at the top and bottom).
 */
  posicao: number;
  /**
 * Chat in a separate window, outside the app.
 */
  detached: boolean;
  /**
 * Chatting in a room without being on the call.
 */
  outside: boolean;
  peekRoom: (room: string) => void;
  /**
 * Message whose image is open in the viewer.
 */
  openImage: string | null;
  showImage: (id: string | null) => void;

  position: (lado: ChatSide, posicao: number) => void;
  detach: () => void;
  collapse: () => void;
  openChat: () => void;
  closeChat: () => void;
  toggleChat: () => void;
  selectTab: (tab: ChatTab) => void;
  joinRoom: (room: string | null) => void;
  setLoading: (loading: boolean) => void;
  applyHistory: (history: ChatHistory) => void;
  receive: (
    message: ChatMessage,
    origin: { idLocal?: string; fromOtherPerson: boolean },
  ) => void;
  applyPin: (message: ChatMessage) => void;
  applyDeletion: (message: DeletedChatMessage) => void;
  applyPreview: (id: string, preview: LinkPreview) => void;
  remove: (ids: string[]) => void;
  addPending: (idLocal: string, label: string) => void;
  setProgress: (idLocal: string, progress: number) => void;
  fail: (idLocal: string, error: string) => void;
  discardPending: (idLocal: string) => void;
  setNotice: (notice: string | null) => void;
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
  open: false,
  tab: "messages",
  room: null,
  messages: [],
  pinned: [],
  hasMore: false,
  loading: false,
  pending: [],
  unread: 0,
  notice: null,
  ...readPosition(),
  detached: false,
  openImage: null,
  outside: false,
  showImage: (openImage) => set({ openImage }),

  // The drawer starts to show the room being peeked at; `open` because whoever asked for it wants to see it.
  peekRoom: (room) =>
    set({
      room,
      outside: true,
      open: true,
      tab: "messages",
      openImage: null,
      messages: [],
      pinned: [],
      hasMore: false,
      loading: true,
      pending: [],
      unread: 0,
      notice: null,
    }),

  position: (side, position) => {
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
  // Detached counts as open: the window is in view, nothing remains unread.
  detach: () => set({ detached: true, open: true, unread: 0 }),
  collapse: () => set((state) => (state.detached ? { detached: false, open: true } : {})),
  openChat: () => set({ open: true, unread: 0 }),
  closeChat: () => set({ open: false }),
  toggleChat: () =>
    set((state) => (state.open ? { open: false } : { open: true, unread: 0 })),
  selectTab: (tab) => set({ tab }),

  joinRoom: (room) =>
    set((state) => ({
      room,
      outside: false,
      // There is no chat outside the room — not even in the detached window.
      detached: room ? state.detached : false,
      openImage: null,
      messages: [],
      pinned: [],
      hasMore: false,
      loading: Boolean(room),
      pending: [],
      unread: 0,
      notice: null,
    })),

  setLoading: (loading) => set({ loading }),

  applyHistory: (history) =>
    set((state) => {
      // Response from a room that has already been left behind.
      if (history.sala !== state.room) return {};
      return {
        messages: merge(state.messages, history.mensagens),
        // The first page has the complete list of pinned items; the following ones, nothing.
        pinned: history.antesDe ? state.pinned : [...history.fixados].sort(byPin),
        hasMore: history.temMais,
        loading: false,
      };
    }),

  receive: (message, { idLocal, fromOtherPerson }) =>
    set((state) => ({
      messages: merge(state.messages, [message]),
      pending: idLocal
        ? state.pending.filter((p) => p.idLocal !== idLocal)
        : state.pending,
      unread: !state.open && fromOtherPerson ? state.unread + 1 : state.unread,
    })),

  applyPin: (message) =>
    set((state) => {
      const others = state.pinned.filter((m) => m.id !== message.id);
      return {
        messages: state.messages.map((m) => (m.id === message.id ? message : m)),
        pinned: message.fixadaEm ? [message, ...others].sort(byPin) : others,
      };
    }),

  applyDeletion: (message) =>
    set((state) => ({
      messages: state.messages.map((m) => (m.id === message.id ? message : m)),
      pinned: state.pinned.filter((m) => m.id !== message.id),
      openImage: state.openImage === message.id ? null : state.openImage,
    })),

  applyPreview: (id, preview) =>
    set((state) => ({
      messages: state.messages.map((m) => (m.id === id ? { ...m, previa: preview } : m)),
      pinned: state.pinned.map((m) => (m.id === id ? { ...m, previa: preview } : m)),
    })),

  remove: (ids) =>
    set((state) => {
      const removed = new Set(ids);
      return {
        messages: state.messages.filter((m) => !removed.has(m.id)),
        pinned: state.pinned.filter((m) => !removed.has(m.id)),
      };
    }),

  addPending: (idLocal, label) =>
    set((state) => ({
      pending: [...state.pending, { idLocal, label, progress: null, error: null }],
    })),
  setProgress: (idLocal, progress) =>
    set((state) => ({
      pending: state.pending.map((p) => (p.idLocal === idLocal ? { ...p, progress } : p)),
    })),
  fail: (idLocal, error) =>
    set((state) => ({
      pending: state.pending.map((p) => (p.idLocal === idLocal ? { ...p, error } : p)),
    })),
  discardPending: (idLocal) =>
    set((state) => ({ pending: state.pending.filter((p) => p.idLocal !== idLocal) })),
  setNotice: (notice) => set({ notice }),
}));
