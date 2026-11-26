import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import type { ChatMessage } from "@/types/chat";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";
import {
  openTextRoom,
  uploadFile,
  sendText,
  peekChat,
  closeTextRoom,
  pin,
  deleteMessage,
  connectChat,
  fileUrl,
} from "./client";

const notify = vi.hoisted(() => ({
  notifyMention: vi.fn(),
  notifyIfNeeded: vi.fn(),
}));
vi.mock("@/lib/notifications/notify", () => notify);

const item = (id: string, author = "bia"): ChatMessage => ({
  id,
  author,
  kind: "text",
  messageText: id,
  createdAt: 1,
  pinnedAt: null,
  pinnedBy: null,
  attachment: null,
});

/**
 * Fake channel: saves what the chat sent and lets the test "receive".
 */
function fakeChannel() {
  let listener: ((m: ServerMessage) => void) | null = null;
  const sent: ClientMessage[] = [];
  return {
    sent: sent,
    token: "tok" as string | null,
    onMessage: (f: (m: ServerMessage) => void) => {
      listener = f;
      return () => (listener = null);
    },
    send: (m: ClientMessage) => sent.push(m),
    deliver: (m: ServerMessage) => listener?.(m),
  };
}

const room = { code: "PATIO", roomName: "Pátio", description: "", icon: "", kind: "voice" as const };
const textRoom = {
  code: "MURAL",
  roomName: "Mural",
  description: "room de messageText",
  icon: "✎",
  kind: "text" as const,
  count: 0,
  canChat: true,
};

describe("chat client", () => {
  let channel: ReturnType<typeof fakeChannel>;
  let disconnect: () => void;

  beforeEach(() => {
    channel = fakeChannel();
    disconnect = connectChat({ channel: channel, myName: () => "ana", server: () => "http://srv:1" });
    useChat.getState().joinRoom(null);
    useCall.setState({ room: null, textRoom: null });
  });
  afterEach(() => disconnect());

  it("entering a room asks for its history", () => {
    channel.deliver({ type: "room-joined", room: room, peers: [] });
    expect(useChat.getState().room).toBe("PATIO");
    expect(channel.sent).toContainEqual({ type: "chat:history" });
  });

  it("coming back from a fall asks for the history again", () => {
    channel.deliver({ type: "resumed" } as ServerMessage);
    expect(channel.sent).toContainEqual({ type: "chat:history" });
  });

  it("own message does not account as unread", () => {
    channel.deliver({ type: "room-joined", room: room, peers: [] });
    channel.deliver({ type: "chat:message", message: item("m1", "ana") });
    channel.deliver({ type: "chat:message", message: item("m2", "bia") });
    expect(useChat.getState().unread).toBe(1);
  });

  // The mention arrives via its own message, coming from the server, precisely to
  // warn anyone who is outside the room: it does not go through the chat list.
  it("mention becomes a notice without needing a message in the list", () => {
    const mencao = {
      type: "chat:mention" as const,
      id: "m9",
      from: "bia",
      room: { code: "MURAL", name: "Mural" },
      messageText: "oi @ana",
    };
    const before = useChat.getState().messages.length;
    channel.deliver(mencao);
    expect(notify.notifyMention).toHaveBeenCalledWith(mencao);
    expect(useChat.getState().messages).toHaveLength(before);
  });

  it("sends trimmed text and ignores empty", () => {
    sendText("   ");
    sendText("  oi  ");
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0]).toMatchObject({ type: "chat:send", messageText: "oi" });
  });

  it("open text room choose the channel and ask to open it on the server", () => {
    useCall.setState({ room: null, textRoom: null, rooms: [textRoom] });
    openTextRoom("MURAL", "1234");
    expect(useChat.getState().room).toBe("MURAL");
    expect(useChat.getState().outside).toBe(true);
    expect(useChat.getState().open).toBe(false);
    expect(channel.sent).toContainEqual({
      type: "room:open",
      code: "MURAL",
      password: "1234",
    });
  });

  it("closing text room without call clears the reading and does not leave the drawer", () => {
    useCall.setState({ room: null, textRoom: textRoom });
    useChat.getState().peekRoom("MURAL");
    closeTextRoom();
    expect(useCall.getState().textRoom).toBeNull();
    expect(useChat.getState().room).toBeNull();
    expect(useChat.getState().outside).toBe(false);
    expect(channel.sent).toContainEqual({ type: "chat:stop-peeking" });
  });

  it("closing text room with call returns the chat to the voice room", () => {
    useCall.setState({ room: room, textRoom: textRoom });
    useChat.getState().peekRoom("MURAL");
    closeTextRoom();
    expect(useChat.getState().room).toBe("PATIO");
    expect(useChat.getState().outside).toBe(false);
    expect(channel.sent).toContainEqual({ type: "chat:history" });
  });

  it("password requested by a text room undoes local selection", () => {
    useChat.getState().peekRoom("MURAL");
    channel.deliver({ type: "password-required", code: "MURAL", wrongAttempt: false, text: true });
    expect(useChat.getState().room).toBeNull();
    expect(useChat.getState().outside).toBe(false);
  });

  it("reading the chat from another room closes the text channel that was open", () => {
    const MURAL = {
      code: "MURAL",
      roomName: "Mural",
      description: "",
      icon: "✎",
      kind: "text" as const,
    };
    useCall.setState({ room: null, textRoom: MURAL });
    useChat.getState().peekRoom("MURAL");

    peekChat("PATIO");

    expect(useCall.getState().textRoom).toBeNull();
    expect(useChat.getState().room).toBe("PATIO");
    expect(useChat.getState().outside).toBe(true);
    expect(channel.sent).toContainEqual({ type: "chat:peek", room: "PATIO" });
  });

  it("reading the room's own chat closes the text channel and returns to it", () => {
    const MURAL = {
      code: "MURAL",
      roomName: "Mural",
      description: "",
      icon: "✎",
      kind: "text" as const,
    };
    useCall.setState({ room: room, textRoom: MURAL });
    useChat.getState().peekRoom("MURAL");

    peekChat("PATIO");

    expect(useCall.getState().textRoom).toBeNull();
    expect(useChat.getState().room).toBe("PATIO");
    expect(useChat.getState().outside).toBe(false);
    expect(useChat.getState().open).toBe(true);
    expect(channel.sent).toContainEqual({ type: "chat:stop-peeking" });
  });

  it("fixed by channel", () => {
    pin("m1", true);
    expect(channel.sent).toContainEqual({ type: "chat:pin", id: "m1", pin: true });
  });

  it("delete message uses the protocol name", () => {
    deleteMessage("m1");
    expect(channel.sent).toContainEqual({ type: "chat:delete", id: "m1" });
  });

  it("mount the URL of the file from the server", () => {
    expect(fileUrl("/chat/arquivos/x?sig=1")).toBe("http://srv:1/chat/arquivos/x?sig=1");
  });

  describe("upload", () => {
    let requests: FakeXhr[];
    class FakeXhr {
      headers: Record<string, string> = {};
      method = "";
      url = "";
      body: unknown;
      status = 0;
      responseText = "";
      upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        requests.push(this);
      }
      open(method: string, url: string) {
        this.method = method;
        this.url = url;
      }
      setRequestHeader(name: string, value: string) {
        this.headers[name] = value;
      }
      send(body: unknown) {
        this.body = body;
      }
    }
    beforeEach(() => {
      requests = [];
      vi.stubGlobal("XMLHttpRequest", FakeXhr);
    });
    afterEach(() => vi.unstubAllGlobals());

    it("uploads with session token and shows progress", () => {
      const file = new Blob(["abc"], { type: "image/png" });
      void uploadFile(file, "foto 1.png");
      const [request] = requests;
      expect(request?.url).toBe("http://srv:1/chat/arquivos");
      expect(request?.headers).toMatchObject({
        Authorization: "Bearer tok",
        "Content-Type": "image/png",
        "X-Vertice-Name": "foto%201.png",
        "X-Vertice-Kind": "file",
      });
      request?.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 } as ProgressEvent);
      expect(useChat.getState().pending[0]).toMatchObject({ label: "foto 1.png", progress: 0.25 });
    });

    it("server refusal becomes a readable error on the pending", async () => {
      const sendPromise = uploadFile(new Blob(["x"]), "grande.bin");
      const [request] = requests;
      request!.status = 413;
      request!.responseText = JSON.stringify({ erro: "Arquivo grande demais." });
      request!.onload?.();
      await sendPromise;
      expect(useChat.getState().pending[0]?.error).toBe("Arquivo grande demais.");
    });

    it("no session, no trying", async () => {
      channel.token = null;
      await uploadFile(new Blob(["x"]), "a.txt");
      expect(requests).toHaveLength(0);
      expect(useChat.getState().pending[0]?.error).toBeTruthy();
    });
  });
});
