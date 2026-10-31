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

const avisar = vi.hoisted(() => ({
  notifyMention: vi.fn(),
  notifyIfNeeded: vi.fn(),
}));
vi.mock("@/lib/notifications/notify", () => avisar);

const item = (id: string, autor = "bia"): ChatMessage => ({
  id,
  autor,
  tipo: "texto",
  texto: id,
  criadaEm: 1,
  fixadaEm: null,
  fixadaPor: null,
  arquivo: null,
});

/**
 * Fake channel: saves what the chat sent and lets the test "receive".
 */
function canalFalso() {
  let listener: ((m: ServerMessage) => void) | null = null;
  const sent: ClientMessage[] = [];
  return {
    enviadas: sent,
    token: "tok" as string | null,
    aoReceber: (f: (m: ServerMessage) => void) => {
      listener = f;
      return () => (listener = null);
    },
    enviar: (m: ClientMessage) => sent.push(m),
    chegar: (m: ServerMessage) => listener?.(m),
  };
}

const room = { code: "PATIO", name: "Pátio", description: "", icon: "", tipo: "voz" as const };
const canalDeTexto = {
  code: "MURAL",
  name: "Mural",
  description: "sala de texto",
  icon: "✎",
  tipo: "texto" as const,
  count: 0,
  podeConversar: true,
};

describe("chat client", () => {
  let canal: ReturnType<typeof canalFalso>;
  let desligar: () => void;

  beforeEach(() => {
    canal = canalFalso();
    desligar = connectChat({ canal, meuNome: () => "ana", servidor: () => "http://srv:1" });
    useChat.getState().entrarNaSala(null);
    useCall.setState({ sala: null, salaDeTexto: null });
  });
  afterEach(() => desligar());

  it("entering a room asks for its history", () => {
    canal.chegar({ type: "room-joined", room: room, peers: [] });
    expect(useChat.getState().sala).toBe("PATIO");
    expect(canal.enviadas).toContainEqual({ type: "chat:historico" });
  });

  it("coming back from a fall asks for the history again", () => {
    canal.chegar({ type: "retomado" } as ServerMessage);
    expect(canal.enviadas).toContainEqual({ type: "chat:historico" });
  });

  it("own message does not account as unread", () => {
    canal.chegar({ type: "room-joined", room: room, peers: [] });
    canal.chegar({ type: "chat:mensagem", mensagem: item("m1", "ana") });
    canal.chegar({ type: "chat:mensagem", mensagem: item("m2", "bia") });
    expect(useChat.getState().naoLidas).toBe(1);
  });

  // The mention arrives via its own message, coming from the server, precisely to
  // warn anyone who is outside the room: it does not go through the chat list.
  it("mention becomes a notice without needing a message in the list", () => {
    const mencao = {
      type: "chat:mencao" as const,
      id: "m9",
      de: "bia",
      sala: { code: "MURAL", name: "Mural" },
      texto: "oi @ana",
    };
    const before = useChat.getState().mensagens.length;
    canal.chegar(mencao);
    expect(avisar.notifyMention).toHaveBeenCalledWith(mencao);
    expect(useChat.getState().mensagens).toHaveLength(before);
  });

  it("sends trimmed text and ignores empty", () => {
    sendText("   ");
    sendText("  oi  ");
    expect(canal.enviadas).toHaveLength(1);
    expect(canal.enviadas[0]).toMatchObject({ type: "chat:enviar", texto: "oi" });
  });

  it("open text room choose the channel and ask to open it on the server", () => {
    useCall.setState({ sala: null, salaDeTexto: null, salas: [canalDeTexto] });
    openTextRoom("MURAL", "1234");
    expect(useChat.getState().sala).toBe("MURAL");
    expect(useChat.getState().deFora).toBe(true);
    expect(useChat.getState().aberto).toBe(false);
    expect(canal.enviadas).toContainEqual({
      type: "sala:abrir",
      code: "MURAL",
      password: "1234",
    });
  });

  it("closing text room without call clears the reading and does not leave the drawer", () => {
    useCall.setState({ sala: null, salaDeTexto: canalDeTexto });
    useChat.getState().espiarSala("MURAL");
    closeTextRoom();
    expect(useCall.getState().salaDeTexto).toBeNull();
    expect(useChat.getState().sala).toBeNull();
    expect(useChat.getState().deFora).toBe(false);
    expect(canal.enviadas).toContainEqual({ type: "chat:parar-de-espiar" });
  });

  it("closing text room with call returns the chat to the voice room", () => {
    useCall.setState({ sala: room, salaDeTexto: canalDeTexto });
    useChat.getState().espiarSala("MURAL");
    closeTextRoom();
    expect(useChat.getState().sala).toBe("PATIO");
    expect(useChat.getState().deFora).toBe(false);
    expect(canal.enviadas).toContainEqual({ type: "chat:historico" });
  });

  it("password requested by a text room undoes local selection", () => {
    useChat.getState().espiarSala("MURAL");
    canal.chegar({ type: "senha-necessaria", code: "MURAL", tentativaErrada: false, texto: true });
    expect(useChat.getState().sala).toBeNull();
    expect(useChat.getState().deFora).toBe(false);
  });

  it("reading the chat from another room closes the text channel that was open", () => {
    const MURAL = {
      code: "MURAL",
      name: "Mural",
      description: "",
      icon: "✎",
      tipo: "texto" as const,
    };
    useCall.setState({ sala: null, salaDeTexto: MURAL });
    useChat.getState().espiarSala("MURAL");

    peekChat("PATIO");

    expect(useCall.getState().salaDeTexto).toBeNull();
    expect(useChat.getState().sala).toBe("PATIO");
    expect(useChat.getState().deFora).toBe(true);
    expect(canal.enviadas).toContainEqual({ type: "chat:espiar", sala: "PATIO" });
  });

  it("reading the room's own chat closes the text channel and returns to it", () => {
    const MURAL = {
      code: "MURAL",
      name: "Mural",
      description: "",
      icon: "✎",
      tipo: "texto" as const,
    };
    useCall.setState({ sala: room, salaDeTexto: MURAL });
    useChat.getState().espiarSala("MURAL");

    peekChat("PATIO");

    expect(useCall.getState().salaDeTexto).toBeNull();
    expect(useChat.getState().sala).toBe("PATIO");
    expect(useChat.getState().deFora).toBe(false);
    expect(useChat.getState().aberto).toBe(true);
    expect(canal.enviadas).toContainEqual({ type: "chat:parar-de-espiar" });
  });

  it("fixed by channel", () => {
    pin("m1", true);
    expect(canal.enviadas).toContainEqual({ type: "chat:pin", id: "m1", pin: true });
  });

  it("delete message uses the protocol name", () => {
    deleteMessage("m1");
    expect(canal.enviadas).toContainEqual({ type: "chat:deleteMessage", id: "m1" });
  });

  it("mount the URL of the file from the server", () => {
    expect(fileUrl("/chat/arquivos/x?sig=1")).toBe("http://srv:1/chat/arquivos/x?sig=1");
  });

  describe("upload", () => {
    let pedidos: XhrFalso[];
    class XhrFalso {
      cabecalhos: Record<string, string> = {};
      metodo = "";
      url = "";
      corpo: unknown;
      status = 0;
      responseText = "";
      upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        pedidos.push(this);
      }
      open(metodo: string, url: string) {
        this.metodo = metodo;
        this.url = url;
      }
      setRequestHeader(name: string, value: string) {
        this.cabecalhos[name] = value;
      }
      send(body: unknown) {
        this.corpo = body;
      }
    }
    beforeEach(() => {
      pedidos = [];
      vi.stubGlobal("XMLHttpRequest", XhrFalso);
    });
    afterEach(() => vi.unstubAllGlobals());

    it("uploads with session token and shows progress", () => {
      const file = new Blob(["abc"], { type: "image/png" });
      void uploadFile(file, "foto 1.png");
      const [pedido] = pedidos;
      expect(pedido?.url).toBe("http://srv:1/chat/arquivos");
      expect(pedido?.cabecalhos).toMatchObject({
        Authorization: "Bearer tok",
        "Content-Type": "image/png",
        "X-Vertice-Nome": "foto%201.png",
        "X-Vertice-Tipo": "arquivo",
      });
      pedido?.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 } as ProgressEvent);
      expect(useChat.getState().pendentes[0]).toMatchObject({ rotulo: "foto 1.png", progresso: 0.25 });
    });

    it("server refusal becomes a readable error on the pending", async () => {
      const envio = uploadFile(new Blob(["x"]), "grande.bin");
      const [pedido] = pedidos;
      pedido!.status = 413;
      pedido!.responseText = JSON.stringify({ erro: "Arquivo grande demais." });
      pedido!.onload?.();
      await envio;
      expect(useChat.getState().pendentes[0]?.erro).toBe("Arquivo grande demais.");
    });

    it("no session, no trying", async () => {
      canal.token = null;
      await uploadFile(new Blob(["x"]), "a.txt");
      expect(pedidos).toHaveLength(0);
      expect(useChat.getState().pendentes[0]?.erro).toBeTruthy();
    });
  });
});
