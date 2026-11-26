import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_SIDE_CLASS, useChat } from "@/stores/chat";
import { useCall } from "@/stores/call";
import { usePeople } from "@/stores/people";
import type { ChatMessage } from "@/types/chat";
import { ChatButton } from "./ChatButton";
import { ChatDrawer } from "./ChatDrawer";

const client = vi.hoisted(() => ({
  pin: vi.fn(),
  deleteMessage: vi.fn(),
  sendText: vi.fn(),
  uploadFile: vi.fn(),
  loadOlder: vi.fn(),
  closeChat: vi.fn(),
  fileUrl: (url: string) => `http://srv${url}`,
}));
vi.mock("@/lib/chat/client", () => client);

vi.mock("@/lib/runtime", () => ({ joinRoom: vi.fn() }));
const runtime = await import("@/lib/runtime");

const gravacao = vi.hoisted(() => ({
  stop: vi.fn(async () => new Blob(["voz"], { type: "audio/webm;codecs=opus" })),
  cancelar: vi.fn(),
  mime: "audio/webm",
}));
vi.mock("@/lib/chat/recorder", () => ({ startRecording: vi.fn(async () => gravacao) }));

const item = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  author: "bia",
  kind: "text",
  messageText: null,
  createdAt: Date.now(),
  pinnedAt: null,
  pinnedBy: null,
  attachment: null,
  ...extra,
});
const anexo = (name: string, mime: string, size = 2048) => ({
  fileName: name,
  mime,
  size: size,
  url: `/chat/arquivos/${name}`,
});

function openWith(messages: ChatMessage[]) {
  const chat = useChat.getState();
  chat.joinRoom("PATIO");
  chat.applyHistory({
    type: "chat:history",
    room: "PATIO",
    before: null,
    messages: messages,
    pinned: messages.filter((m) => m.pinnedAt),
    hasMore: false,
  });
  chat.openChat();
  chat.selectTab("messages");
  render(<ChatDrawer />);
}

describe("chat drawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePeople.setState({ lists: {}, loading: {}, error: {} });
    useCall.setState({
      name: "ana",
      rooms: [{ code: "ESTUDIO", roomName: "Estúdio", description: "", icon: "x", count: 0, participants: [] }],
    });
  });

  it("shows each type of item in the right way", () => {
    openWith([
      item("t", { messageText: "olá" }),
      item("i", { kind: "file", attachment: anexo("foto.png", "image/png") }),
      item("a", { kind: "voice", attachment: anexo("voz.webm", "audio/webm") }),
      item("f", { kind: "file", attachment: anexo("musica.mp3", "application/octet-stream") }),
      item("d", { kind: "file", attachment: anexo("notas.pdf", "application/pdf") }),
      item("s", { kind: "file", attachment: anexo("x.svg", "image/svg+xml") }),
    ]);
    expect(screen.getByText("olá")).toBeInTheDocument();
    expect(screen.getByAltText("foto.png")).toHaveAttribute("src", "http://srv/chat/arquivos/foto.png");
    const playerDeVoz = screen.getByTestId("item-a").querySelector("audio");
    expect(playerDeVoz).toBeTruthy();
    expect(getComputedStyle(playerDeVoz!).display).not.toBe("none");
    expect(screen.getByText("mensagem de voz")).toBeInTheDocument();
    // Old messages or messages from some systems kept the generic type, but
    // the name still says it's audio: they can't just become file text.
    expect(
      screen.getByTestId("item-f").querySelector("audio"),
    ).toBeTruthy();
    const pdf = screen.getByText("notas.pdf").closest("a");
    expect(pdf).toHaveAttribute("download", "notas.pdf");
    expect(pdf).toHaveTextContent("2,0 KB");
    // SVG never becomes <img>: it is downloaded like any file.
    expect(screen.getByTestId("item-s").querySelector("img")).toBeNull();
  });

  it("clicking the image opens the viewer; ← → navigate; Esc closes", () => {
    openWith([
      item("i1", { kind: "file", attachment: anexo("um.png", "image/png") }),
      item("t", { messageText: "no meio" }),
      item("i2", { kind: "file", attachment: anexo("dois.png", "image/png") }),
    ]);
    fireEvent.click(screen.getByTestId("open-image-i1"));
    const visor = screen.getByTestId("image-viewer");
    expect(visor).toHaveTextContent("1 de 2");
    expect(visor.querySelector(".image-viewer-img")).toHaveAttribute("src", "http://srv/chat/arquivos/um.png");
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(screen.getByTestId("image-viewer")).toHaveTextContent("2 de 2");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("image-viewer")).toBeNull();
    // Viewer Esc does not close the drawer together.
    expect(useChat.getState().open).toBe(true);
  });

  it("YouTube link becomes cover; the player only loads on click, without microphone or camera", () => {
    openWith([item("y", { messageText: "olha https://youtu.be/dQw4w9WgXcQ" })]);
    expect(screen.queryByTestId("youtube-dQw4w9WgXcQ")).toBeNull();
    fireEvent.click(screen.getByTestId("youtube-cover-dQw4w9WgXcQ"));
    const player = screen.getByTestId("youtube-dQw4w9WgXcQ");
    expect(player).toHaveAttribute("src", expect.stringContaining("youtube-nocookie.com/embed/dQw4w9WgXcQ"));
    expect(player.getAttribute("allow")).not.toMatch(/microphone|camera|display-capture/);
  });

  it("markdown: colored code block with copy, and clickable links", () => {
    openWith([item("c", { messageText: "veja https://x.org\n```js\nconst a = 1;\n```" })]);
    const link = screen.getByRole("link", { name: "https://x.org" });
    expect(link).toHaveAttribute("target", "_blank");
    const bloco = screen.getByTestId("item-c").querySelector(".chat-code-block");
    expect(bloco).toHaveTextContent("js");
    expect(bloco?.querySelector(".hljs-keyword")).toHaveTextContent("const");
    expect(screen.getByRole("button", { name: "copiar" })).toBeInTheDocument();
  });

  it("with ``` open, Enter breaks the line instead of sending", () => {
    openWith([]);
    const field = screen.getByTestId("chat-field");
    fireEvent.change(field, { target: { value: "```js\nfunction a() {" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(client.sendText).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "```js\nfunction a() {}\n```" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(client.sendText).toHaveBeenCalledTimes(1);
  });

  it("link preview appears as a card when it arrives", () => {
    openWith([item("p", { messageText: "https://exemplo.com/a" })]);
    expect(screen.queryByTestId("link-preview")).toBeNull();
    act(() =>
      useChat.getState().applyPreview("p", {
        url: "https://exemplo.com/a",
        title: "Um artigo",
        description: "sobre algo",
        image: "https://exemplo.com/capa.png",
        site: "Exemplo",
      }),
    );
    const cartao = screen.getByTestId("link-preview");
    expect(cartao).toHaveAttribute("href", "https://exemplo.com/a");
    expect(cartao).toHaveTextContent("Exemplo");
    expect(cartao).toHaveTextContent("Um artigo");
    expect(cartao.querySelector("img")).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it("Enter sends; Shift+Enter breaks the line", () => {
    openWith([]);
    const field = screen.getByTestId("chat-field");
    fireEvent.change(field, { target: { value: "linha 1" } });
    fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
    expect(client.sendText).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: "Enter" });
    expect(client.sendText).toHaveBeenCalledWith("linha 1");
    expect(field).toHaveValue("");
  });

  it("only the message itself shows delete, and confirms before asking", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    openWith([item("minha", { author: "ana", messageText: "minha" }), item("outra", { author: "bia", messageText: "outra" })]);
    expect(screen.getByTestId("deleteMessage-minha")).toBeInTheDocument();
    expect(screen.queryByTestId("deleteMessage-outra")).toBeNull();
    fireEvent.click(screen.getByTestId("deleteMessage-minha"));
    expect(window.confirm).toHaveBeenCalled();
    expect(client.deleteMessage).toHaveBeenCalledWith("minha");
  });

  it("a room moderator can delete someone else's message", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    useCall.setState({
      rooms: [
        {
          code: "PATIO",
          roomName: "Pátio",
          description: "",
          icon: "x",
          count: 0,
          participants: [],
          canDeleteMessages: true,
        },
      ],
    });
    openWith([item("de-outra", { author: "bia", messageText: "apagável" })]);
    const button = screen.getByTestId("deleteMessage-de-outra");
    expect(button).toBeInTheDocument();
    fireEvent.click(button);
    expect(client.deleteMessage).toHaveBeenCalledWith("de-outra");
  });

  it("if you cancel confirmation, it does not delete", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    openWith([item("minha", { author: "ana", messageText: "minha" })]);
    fireEvent.click(screen.getByTestId("deleteMessage-minha"));
    expect(client.deleteMessage).not.toHaveBeenCalled();
  });

  it("deletion leaves the track without content or attachments", () => {
    openWith([item("m1", { author: "ana", messageText: "segredo", attachment: anexo("x.png", "image/png") })]);
    act(() => useChat.getState().applyDeletion({ id: "m1", author: "ana", createdAt: 1, deletedAt: 2 }));
    const apagada = screen.getByTestId("item-m1");
    // Just a warning: no one who sent it and no time.
    expect(apagada).toHaveTextContent(/^Mensagem excluída$/);
    expect(apagada.querySelector("time, header")).toBeNull();
    expect(apagada.querySelector("img")).toBeNull();
    expect(apagada.querySelector(".chat-text")).toBeNull();
    expect(screen.queryByTestId("deleteMessage-m1")).toBeNull();
  });

  describe("talking from outside, without joining the call", () => {
    function espiar(messages: ChatMessage[]) {
      const chat = useChat.getState();
      chat.peekRoom("ESTUDIO");
      chat.applyHistory({
        type: "chat:history",
        room: "ESTUDIO",
        before: null,
        messages: messages,
        pinned: [],
        hasMore: false,
      });
      render(<ChatDrawer />);
    }

    it("shows messages and the writing field, with a notice that you are outside the call", () => {
      espiar([item("a", { messageText: "oi da room" })]);
      expect(screen.getByText("oi da room")).toBeInTheDocument();
      expect(screen.getByTestId("chat-outside-call")).toHaveTextContent("Estúdio");
      expect(screen.getByTestId("chat-field")).toBeInTheDocument();
      expect(screen.getByLabelText("Anexar arquivo")).toBeInTheDocument();
    });

    it("write from outside: the message goes to the room chat", () => {
      espiar([]);
      fireEvent.change(screen.getByTestId("chat-field"), { target: { value: "oi de fora" } });
      fireEvent.keyDown(screen.getByTestId("chat-field"), { key: "Enter" });
      expect(client.sendText).toHaveBeenCalledWith("oi de fora");
    });

    it("'Enter the room' enters the call", () => {
      espiar([]);
      fireEvent.click(screen.getByRole("button", { name: "Entrar na sala" }));
      expect(runtime.joinRoom).toHaveBeenCalledWith("ESTUDIO");
    });

    it("fix, delete the message itself and upload files, like inside", () => {
      useCall.setState({ name: "bia" });
      espiar([item("a", { messageText: "da bia", author: "bia" })]);
      expect(screen.getByTestId("pin-a")).toBeInTheDocument();
      expect(screen.getByTestId("deleteMessage-a")).toBeInTheDocument();
      const file = new File(["x"], "x.png", { type: "image/png" });
      const gaveta = screen.getByTestId("item-a").closest("aside")!;
      fireEvent.paste(gaveta, { clipboardData: { files: [file] } });
      expect(client.uploadFile).toHaveBeenCalledTimes(1);
    });

    it("closing the drawer stops reading the room (and returns to your own chat, if you are in one)", () => {
      espiar([]);
      fireEvent.click(screen.getByRole("button", { name: "Fechar chat" }));
      expect(client.closeChat).toHaveBeenCalled();
    });
  });

  it("the pin pins and unpins", () => {
    openWith([item("m1", { messageText: "a" }), item("m2", { messageText: "b", pinnedAt: 1, pinnedBy: "ana" })]);
    fireEvent.click(screen.getByTestId("pin-m1"));
    fireEvent.click(screen.getByTestId("pin-m2"));
    expect(client.pin).toHaveBeenCalledWith("m1", true);
    expect(client.pin).toHaveBeenCalledWith("m2", false);
    expect(screen.getByText("fixado por ana")).toBeInTheDocument();
  });

  it("the pinned tab only shows pinned ones", () => {
    openWith([item("m1", { messageText: "comum" }), item("m2", { messageText: "importante", pinnedAt: 1 })]);
    fireEvent.click(screen.getByTestId("tab-pinned"));
    expect(screen.getByTestId("tab-pinned")).toHaveTextContent("Fixados · 1");
    expect(screen.getByText("importante")).toBeInTheDocument();
    expect(screen.queryByText("comum")).toBeNull();
  });

  it("the People tab lists who sees the room, online first", () => {
    // Before drawing: the message item and the composer also sign the
    // list (this is where the mentions come from), and change the store after rendering
    // it would be an update outside the act.
    usePeople.setState({
      lists: {
        PATIO: [
          { userName: "ana", online: true, role: { name: "DJ", color: "#c7f277" } },
          { userName: "zeca", online: false },
        ],
      },
      loading: {},
      error: {},
    });
    openWith([item("m1", { messageText: "comum" })]);
    fireEvent.click(screen.getByTestId("tab-people"));
    expect(screen.getByTestId("person-PATIO-ana")).toHaveAttribute("data-online", "true");
    expect(screen.getByTestId("person-PATIO-zeca")).toHaveAttribute("data-online", "false");
    // The flap changes the body of the drawer: messages and composer leave the scene.
    expect(screen.queryByText("comum")).toBeNull();
    expect(screen.queryByTestId("chat-field")).toBeNull();
  });

  it("pasting an image (or a print) sends it as an attachment, with a name and time", () => {
    openWith([]);
    const print = new File(["png"], "image.png", { type: "image/png" });
    fireEvent.paste(screen.getByTestId("chat-field"), {
      clipboardData: { files: [print], types: ["Files"], getData: () => "" },
    });
    expect(client.uploadFile).toHaveBeenCalledTimes(1);
    expect(client.uploadFile).toHaveBeenCalledWith(
      print,
      expect.stringMatching(/^print-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/),
    );
  });

  it("file pasted with proper name keeps the name", () => {
    openWith([]);
    const foto = new File(["jpg"], "ferias.jpg", { type: "image/jpeg" });
    fireEvent.paste(screen.getByTestId("chat-list"), {
      clipboardData: { files: [foto], types: ["Files"], getData: () => "" },
    });
    expect(client.uploadFile).toHaveBeenCalledWith(foto, "ferias.jpg");
  });

  it("pasted text keeps going to the message box", () => {
    openWith([]);
    fireEvent.paste(screen.getByTestId("chat-field"), {
      clipboardData: { files: [], types: ["text/plain"], getData: () => "oi" },
    });
    expect(client.uploadFile).not.toHaveBeenCalled();
  });

  it("record and send the actual voice", async () => {
    openWith([]);
    await act(async () => fireEvent.click(screen.getByTestId("record-voice")));
    await act(async () => fireEvent.click(screen.getByTestId("send-recording")));
    expect(gravacao.cancelar).not.toHaveBeenCalled();
    expect(client.uploadFile).toHaveBeenCalledWith(
      expect.any(Blob),
      expect.stringMatching(/^voice-.*\.webm$/),
      "voice",
    );
  });
});

describe("chat button", () => {
  it("shows unread items and opens the drawer", () => {
    const chat = useChat.getState();
    chat.joinRoom("PATIO");
    chat.closeChat();
    chat.receive(item("m1"), { fromOtherPerson: true });
    render(<ChatButton />);
    expect(screen.getByTestId("unread")).toHaveTextContent("1");
    fireEvent.click(screen.getByTestId("chat-button"));
    expect(useChat.getState().open).toBe(true);
    expect(screen.queryByTestId("unread")).toBeNull();
  });
});

describe("drag the chat button", () => {
  beforeEach(() => {
    useChat.getState().joinRoom("PATIO");
    useChat.getState().collapse();
    useChat.getState().closeChat();
    useChat.getState().position("direita", 0.8);
    Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  });

  const drag = (button: HTMLElement, until: { x: number; y: number }) => {
    fireEvent.pointerDown(button, { button: 0, clientX: 950, clientY: 600, pointerId: 1 });
    fireEvent.pointerMove(button, { clientX: 700, clientY: 500, pointerId: 1 });
    fireEvent.pointerMove(button, { clientX: until.x, clientY: until.y, pointerId: 1 });
    fireEvent.pointerUp(button, { clientX: until.x, clientY: until.y, pointerId: 1 });
    fireEvent.click(button);
  };

  it.each([
    // Dropped where the nearest edge is...
    { ate: { x: 120, y: 400 }, lado: "esquerda", posicao: 0.5 },
    { ate: { x: 900, y: 200 }, lado: "direita", posicao: 0.25 },
    { ate: { x: 250, y: 40 }, lado: "topo", posicao: 0.25 },
    { ate: { x: 750, y: 770 }, lado: "baixo", posicao: 0.75 },
  ])("sticks to the closest edge ($side) and does not open the drawer", ({ ate, lado, posicao }) => {
    render(<ChatButton />);
    const button = screen.getByTestId("chat-button");
    drag(button, ate);
    expect(useChat.getState()).toMatchObject({ lado, posicao, open: false });
    expect(button).toHaveClass(`side-${CHAT_SIDE_CLASS[lado as keyof typeof CHAT_SIDE_CLASS]}`);
  });

  it("dropped outside the window, highlights the chat instead of switching sides", () => {
    render(<ChatButton />);
    drag(screen.getByTestId("chat-button"), { x: 1100, y: 300 });
    expect(useChat.getState()).toMatchObject({ detached: true, lado: "direita" });
  });

  it("a still tap keeps opening", () => {
    render(<ChatButton />);
    const button = screen.getByTestId("chat-button");
    fireEvent.pointerDown(button, { button: 0, clientX: 950, clientY: 600, pointerId: 1 });
    fireEvent.pointerMove(button, { clientX: 952, clientY: 601, pointerId: 1 });
    fireEvent.pointerUp(button, { clientX: 952, clientY: 601, pointerId: 1 });
    fireEvent.click(button);
    expect(useChat.getState().open).toBe(true);
    expect(useChat.getState().lado).toBe("direita");
  });

  it.each(["esquerda", "topo", "baixo"] as const)("the drawer opens next to the button (%s)", (lado) => {
    useChat.getState().position(lado, 0.5);
    useChat.getState().openChat();
    render(<ChatDrawer />);
    expect(screen.getByTestId("chat-drawer")).toHaveClass(`side-${CHAT_SIDE_CLASS[lado as keyof typeof CHAT_SIDE_CLASS]}`);
  });
});
