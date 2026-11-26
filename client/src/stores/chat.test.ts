import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";
import type { ChatMessage } from "@/types/chat";
import { useChat } from "./chat";

const item = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  author: "ana",
  kind: "text",
  messageText: id,
  createdAt: Number(id.replace(/\D/g, "")) || 1,
  pinnedAt: null,
  pinnedBy: null,
  attachment: null,
  ...extra,
});

const historico = (messages: ChatMessage[], extra = {}) => ({
  type: "chat:history" as const,
  room: "PATIO",
  before: null,
  messages: messages,
  pinned: messages.filter((m) => m.pinnedAt),
  hasMore: false,
  ...extra,
});

const state = () => useChat.getState();

describe("chat store", () => {
  beforeEach(() => state().joinRoom("PATIO"));

  it("entering a room starts from scratch", () => {
    state().applyHistory(historico([item("m1")]));
    state().joinRoom("ESTUDIO");
    expect(state().messages).toEqual([]);
    expect(state().room).toBe("ESTUDIO");
  });

  it("history from another room is ignored (delayed response)", () => {
    state().applyHistory({ ...historico([item("m1")]), room: "ESTUDIO" });
    expect(state().messages).toEqual([]);
  });

  it("old pages come in first, without duplication", () => {
    state().applyHistory(historico([item("m3"), item("m4")], { hasMore: true }));
    state().applyHistory(historico([item("m1"), item("m2"), item("m3")], { before: 3 }));
    expect(state().messages.map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4"]);
    expect(state().hasMore).toBe(false);
  });

  it("new message appears at the end and changes the 'sending' of the sender", () => {
    state().addPending("l1", "foto.png");
    state().receive(item("m9"), { idLocal: "l1", fromOtherPerson: false });
    expect(state().messages.at(-1)?.id).toBe("m9");
    expect(state().pending).toEqual([]);
  });

  it("account can't be read only when someone else's drawer is closed", () => {
    state().closeChat();
    state().receive(item("m1"), { fromOtherPerson: true });
    state().receive(item("m2"), { fromOtherPerson: false });
    expect(state().unread).toBe(1);
    state().openChat();
    expect(state().unread).toBe(0);
    state().receive(item("m3"), { fromOtherPerson: true });
    expect(state().unread).toBe(0);
  });

  it("pinning puts it in the pinned tab, most recent first; unpinning removes it", () => {
    state().applyHistory(historico([item("m1"), item("m2")]));
    state().applyPin(item("m1", { pinnedAt: 10, pinnedBy: "bia" }));
    state().applyPin(item("m2", { pinnedAt: 20, pinnedBy: "bia" }));
    expect(state().pinned.map((m) => m.id)).toEqual(["m2", "m1"]);
    expect((state().messages[0] as ChatMessage | undefined)?.pinnedBy).toBe("bia");

    state().applyPin(item("m2"));
    expect(state().pinned.map((m) => m.id)).toEqual(["m1"]);
  });

  it("fixed old, off page loaded, still appears in tab", () => {
    state().applyHistory({
      ...historico([item("m50")]),
      pinned: [item("m1", { pinnedAt: 5, pinnedBy: "ana" })],
    });
    expect(state().pinned.map((m) => m.id)).toEqual(["m1"]);
  });

  it("spy on a room: its chat appears in reading mode, without entering", () => {
    state().joinRoom("PATIO");
    state().applyHistory(historico([item("m1")]));
    state().peekRoom("ESTUDIO");
    expect(state()).toMatchObject({ room: "ESTUDIO", outside: true, open: true, messages: [], loading: true });
    // The history of the peeked room is accepted; the one in another room was left behind.
    state().applyHistory(historico([item("m2")], { room: "ESTUDIO" }));
    expect(state().messages.map((m) => m.id)).toEqual(["m2"]);
    state().applyHistory(historico([item("m3")], { room: "PATIO" }));
    expect(state().messages.map((m) => m.id)).toEqual(["m2"]);
  });

  it("entering a room (or leaving them all) ends reading mode", () => {
    state().peekRoom("ESTUDIO");
    state().joinRoom("ESTUDIO");
    expect(state().outside).toBe(false);
    state().peekRoom("PATIO");
    state().joinRoom(null);
    expect(state().outside).toBe(false);
  });

  it("deletion leaves a trace, but removes the file and pinned files", () => {
    state().applyHistory(historico([item("m1", { messageText: "deleteMessage", pinnedAt: 1, attachment: { fileName: "x.png", mime: "image/png", size: 1, url: "/x" } })]));
    state().applyDeletion({ id: "m1", author: "ana", createdAt: 1, deletedAt: 9 });
    expect(state().messages).toEqual([{ id: "m1", author: "ana", createdAt: 1, deletedAt: 9 }]);
    expect(state().pinned).toEqual([]);
  });

  it("expired items disappear from both lists", () => {
    state().applyHistory(historico([item("m1"), item("m2", { pinnedAt: 1 })]));
    state().remove(["m1", "m2"]);
    expect(state().messages).toEqual([]);
    expect(state().pinned).toEqual([]);
  });

  it("tracks the progress and failure of a send", () => {
    state().addPending("l1", "video.mp4");
    state().setProgress("l1", 0.5);
    expect(state().pending[0]?.progress).toBe(0.5);
    state().fail("l1", "Arquivo grande demais.");
    expect(state().pending[0]?.error).toBe("Arquivo grande demais.");
  });
});

describe("chat button role", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  const reabrir = async () => (await import("./chat")).useChat.getState();

  it("with nothing saved, it's on the right, near the end of the screen", async () => {
    expect(await reabrir()).toMatchObject({ lado: "direita", posicao: 0.82 });
  });

  it("guard side and role between openings, stuck inside the edge", async () => {
    (await reabrir()).position("topo", 1.7);
    expect(await reabrir()).toMatchObject({ lado: "topo", posicao: 1 });
  });

  it("accepts all four sides", async () => {
    for (const lado of ["esquerda", "direita", "topo", "baixo"] as const) {
      (await reabrir()).position(lado, 0.5);
      expect((await reabrir()).lado).toBe(lado);
    }
  });

  it("reads the role saved in the old format (height)", async () => {
    localStorage.setItem(STORAGE.chatPosition, JSON.stringify({ lado: "esquerda", altura: 0.3 }));
    expect(await reabrir()).toMatchObject({ lado: "esquerda", posicao: 0.3 });
  });

  it("corrupted saved value returns to default", async () => {
    localStorage.setItem(STORAGE.chatPosition, "{lixo");
    expect(await reabrir()).toMatchObject({ lado: "direita", posicao: 0.82 });
  });
});

describe("chat highlighted in its own window", () => {
  beforeEach(() => {
    useChat.getState().joinRoom("PATIO");
    useChat.getState().collapse();
    useChat.getState().closeChat();
  });

  it("highlighting opens the chat outside and stops counting unread", () => {
    useChat.getState().detach();
    expect(useChat.getState()).toMatchObject({ detached: true, open: true });
    useChat.getState().receive(
      { id: "m1", author: "bia", kind: "text", messageText: "oi", createdAt: 1, pinnedAt: null, pinnedBy: null, attachment: null },
      { fromOtherPerson: true },
    );
    expect(useChat.getState().unread).toBe(0);
  });

  it("collapse back inside, open", () => {
    useChat.getState().detach();
    useChat.getState().collapse();
    expect(useChat.getState()).toMatchObject({ detached: false, open: true });
  });

  it("leaving the room collects", () => {
    useChat.getState().detach();
    useChat.getState().joinRoom(null);
    expect(useChat.getState().detached).toBe(false);
  });
});
