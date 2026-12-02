import { describe, expect, it } from "vitest";
import { STORAGE } from "@/config";
import { unreadCount, useNotifications } from "./notifications";

const base = {
  type: "message" as const,
  title: "bia",
  body: "hi",
  room: { code: "PATIO", name: "Pátio" },
  authorName: "bia",
};

describe("notification center", () => {
  it("adds newest first, counts unread and marks all as read", () => {
    useNotifications.setState({ items: [] });
    const store = useNotifications.getState();
    store.add(base);
    store.add({ ...base, type: "attention", body: "called you" });

    let items = useNotifications.getState().items;
    expect(items).toHaveLength(2);
    expect(items[0]?.type).toBe("attention");
    expect(unreadCount(items)).toBe(2);

    useNotifications.getState().markAllRead();
    items = useNotifications.getState().items;
    expect(unreadCount(items)).toBe(0);
  });

  it("marks one item and clears the center", () => {
    useNotifications.setState({ items: [] });
    const item = useNotifications.getState().add(base);
    useNotifications.getState().markRead(item.id);
    expect(useNotifications.getState().items[0]?.read).toBe(true);

    useNotifications.getState().clear();
    expect(useNotifications.getState().items).toEqual([]);
  });

  it("persists the unread center for the current server", () => {
    useNotifications.setState({ items: [] });
    useNotifications.getState().add(base);
    const saved = JSON.parse(
      localStorage.getItem(STORAGE.notificationsCenter) ?? "[]",
    );
    expect(saved).toHaveLength(1);
    expect(saved[0].read).toBe(false);

    useNotifications.getState().markAllRead();
    const read = JSON.parse(
      localStorage.getItem(STORAGE.notificationsCenter) ?? "[]",
    );
    expect(read[0].read).toBe(true);
  });

  it("keeps the room and author identifiers", () => {
    useNotifications.setState({ items: [] });
    useNotifications.getState().add({
      ...base,
      type: "attention",
      authorId: "peer-1",
      authorName: "Bia",
    });
    const item = useNotifications.getState().items[0]!;
    expect(item.room).toEqual({ code: "PATIO", name: "Pátio" });
    expect(item.authorId).toBe("peer-1");
    expect(item.authorName).toBe("Bia");
  });
});
