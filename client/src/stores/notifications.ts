// In-app notification center. It is deliberately separate from the chat store:
// attention calls, mentions and messages all land here, with the identifiers
// needed to open the right room from the bell.
import { create } from "zustand";

export type NotificationKind = "atencao" | "mensagem" | "mencao";

export interface AppNotification {
  id: string;
  tipo: NotificationKind;
  titulo: string;
  texto: string;
  sala?: { code: string; name: string };
  autorId?: string;
  autorNome?: string;
  criadaEm: number;
  lida: boolean;
}

interface NotificationState {
  itens: AppNotification[];
  adicionar: (
    entrada: Omit<AppNotification, "id" | "criadaEm" | "lida">,
  ) => AppNotification;
  marcarLida: (id: string) => void;
  marcarTodasLidas: () => void;
  limpar: () => void;
}

const MAXIMO = 50;

const novoId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `n-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const useNotifications = create<NotificationState>((set) => ({
  itens: [],
  adicionar: (entrada) => {
    const item: AppNotification = {
      ...entrada,
      id: novoId(),
      criadaEm: Date.now(),
      lida: false,
    };
    set((state) => ({
      itens: [item, ...state.itens].slice(0, MAXIMO),
    }));
    return item;
  },
  marcarLida: (id) =>
    set((state) => ({
      itens: state.itens.map((item) =>
        item.id === id ? { ...item, lida: true } : item,
      ),
    })),
  marcarTodasLidas: () =>
    set((state) => ({
      itens: state.itens.map((item) =>
        item.lida ? item : { ...item, lida: true },
      ),
    })),
  limpar: () => set({ itens: [] }),
}));

export const naoLidas = (itens: AppNotification[]): number =>
  itens.filter((item) => !item.lida).length;
