// In-app notification center. It is deliberately separate from the chat store:
// attention calls, mentions and messages all land here, with the identifiers
// needed to open the right room from the bell.
import { create } from "zustand";

export type NotificationKind = "attention" | "message" | "mention";

export interface AppNotification {
  id: string;
  type: NotificationKind;
  title: string;
  body: string;
  room?: { code: string; name: string };
  authorId?: string;
  authorName?: string;
  createdAt: number;
  read: boolean;
}

interface NotificationState {
  items: AppNotification[];
  add: (
    entry: Omit<AppNotification, "id" | "createdAt" | "read">,
  ) => AppNotification;
  markRead: (id: string) => void;
  markAllRead: () => void;
  clear: () => void;
}

const MAX_ITEMS = 50;

const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `n-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const useNotifications = create<NotificationState>((set) => ({
  items: [],
  add: (entry) => {
    const item: AppNotification = {
      ...entry,
      id: newId(),
      createdAt: Date.now(),
      read: false,
    };
    set((state) => ({
      items: [item, ...state.items].slice(0, MAX_ITEMS),
    }));
    return item;
  },
  markRead: (id) =>
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id ? { ...item, read: true } : item,
      ),
    })),
  markAllRead: () =>
    set((state) => ({
      items: state.items.map((item) =>
        item.read ? item : { ...item, read: true },
      ),
    })),
  clear: () => set({ items: [] }),
}));

export const unreadCount = (items: AppNotification[]): number =>
  items.filter((item) => !item.read).length;
