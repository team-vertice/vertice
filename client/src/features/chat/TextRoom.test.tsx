import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { usePeople } from "@/stores/people";
import type { ChatMessage } from "@/types/chat";
import type { Room } from "@/types/signaling-internal";
import { SalaDeTexto } from "./TextRoom";

vi.mock("@/lib/chat/client", () => ({ closeTextRoom: vi.fn() }));
const chat = await import("@/lib/chat/client");

const ROOM: Room = {
  code: "MURAL",
  name: "Mural",
  description: "sala de texto",
  icon: "✎",
  tipo: "texto",
  podeConversar: true,
};

const message = (extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: "m1",
  autor: "marina",
  tipo: "texto",
  texto: "primeira",
  criadaEm: 1,
  fixadaEm: null,
  fixadaPor: null,
  arquivo: null,
  ...extra,
});

function open({ sala = {}, chat = {} }: { sala?: Partial<Room>; chat?: object } = {}) {
  useCall.setState({
    modo: "servidor",
    autenticado: true,
    conta: true,
    nome: "marina",
    meuId: "eu",
    sala: null,
    salaDeTexto: { ...ROOM, ...sala },
    salas: [
      {
        code: "MURAL",
        name: "Mural",
        description: "",
        icon: "✎",
        tipo: "texto",
        count: 1,
        podeConversar: sala.podeConversar !== false,
      },
    ],
  });
  useChat.setState({
    aberto: false,
    deFora: false,
    sala: "MURAL",
    aba: "mensagens",
    mensagens: [message()],
    fixados: [],
    temMais: false,
    carregando: false,
    pendentes: [],
    aviso: null,
    ...chat,
  });
}

describe("text room", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePeople.setState({ listas: {}, carregando: {}, erro: {} });
  });

  it("shows the chat in the center, with the name of the room and the composer", () => {
    open();
    render(<SalaDeTexto />);
    expect(screen.getByTestId("sala-de-texto")).toBeInTheDocument();
    expect(screen.getByText("Mural")).toBeInTheDocument();
    expect(screen.getByText("primeira")).toBeInTheDocument();
    expect(screen.getByTestId("campo-do-chat")).toBeInTheDocument();
  });

  it("respects permission to chat", () => {
    open({ sala: { podeConversar: false } });
    render(<SalaDeTexto />);
    expect(screen.getByTestId("chat-bloqueado")).toBeInTheDocument();
    expect(screen.queryByTestId("campo-do-chat")).toBeNull();
  });

  it("close the text room using the top button, without leaving the call", async () => {
    open();
    render(<SalaDeTexto />);
    await userEvent.click(screen.getByTestId("fechar-sala-de-texto"));
    expect(chat.closeTextRoom).toHaveBeenCalled();
  });

  it("a aba Fixados mostra as mensagens fixadas", async () => {
    open({
      chat: { fixados: [message({ id: "f1", texto: "fixada", fixadaEm: 2, fixadaPor: "marina" })] },
    });
    render(<SalaDeTexto />);
    await userEvent.click(screen.getByTestId("aba-fixados"));
    expect(screen.getByText("fixada")).toBeInTheDocument();
  });

});
