// In-app notification center. It is deliberately separate from the chat store:
// attention calls, mentions and messages all land here, with the identifiers
// needed to open the right room from the bell.
import { create } from "zustand";
import { STORAGE } from "@/config";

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

function readItems(): AppNotification[] {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(STORAGE.notificationsCenter) ?? "[]",
    ) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is AppNotification =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as AppNotification).id === "string" &&
          typeof (item as AppNotification).title === "string" &&
          typeof (item as AppNotification).body === "string" &&
          typeof (item as AppNotification).createdAt === "number",
      )
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

function saveItems(items: AppNotification[]): void {
  try {
    localStorage.setItem(
      STORAGE.notificationsCenter,
      JSON.stringify(items.slice(0, MAX_ITEMS)),
    );
  } catch {
    // Private mode: the center still works for this launch.
  }
}

export const useNotifications = create<NotificationState>((set) => ({
  // Per-origin: each server keeps its own unread center, so switching back
  // restores the badge instead of starting from zero.
  items: readItems(),
  add: (entry) => {
    const item: AppNotification = {
      ...entry,
      id: newId(),
      createdAt: Date.now(),
      read: false,
    };
    set((state) => {
      const items = [item, ...state.items].slice(0, MAX_ITEMS);
      saveItems(items);
      return { items };
    });
    return item;
  },
  markRead: (id) =>
    set((state) => {
      const items = state.items.map((item) =>
        item.id === id ? { ...item, read: true } : item,
      );
      saveItems(items);
      return { items };
    }),
  markAllRead: () =>
    set((state) => {
      const items = state.items.map((item) =>
        item.read ? item : { ...item, read: true },
      );
      saveItems(items);
      return { items };
    }),
  clear: () => {
    saveItems([]);
    set({ items: [] });
  },
}));

export const unreadCount = (items: AppNotification[]): number =>
  items.filter((item) => !item.read).length;
