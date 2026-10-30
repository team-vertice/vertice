import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { usePessoas } from "@/stores/people";
import type { ChatMessage } from "@/types/chat";
import type { Room } from "@/types/signaling";
import { SalaDeTexto } from "./TextRoom";

vi.mock("@/lib/chat/client", () => ({ closeTextRoom: vi.fn() }));
const chat = await import("@/lib/chat/client");

const SALA: Room = {
  code: "MURAL",
  name: "Mural",
  description: "sala de texto",
  icon: "✎",
  tipo: "texto",
  podeConversar: true,
};

const mensagem = (extra: Partial<ChatMessage> = {}): ChatMessage => ({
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

function abrir({ sala = {}, chat = {} }: { sala?: Partial<Room>; chat?: object } = {}) {
  useCall.setState({
    modo: "servidor",
    autenticado: true,
    conta: true,
    nome: "marina",
    meuId: "eu",
    sala: null,
    salaDeTexto: { ...SALA, ...sala },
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
    mensagens: [mensagem()],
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
    usePessoas.setState({ listas: {}, carregando: {}, erro: {} });
  });

  it("shows the chat in the center, with the name of the room and the composer", () => {
    abrir();
    render(<SalaDeTexto />);
    expect(screen.getByTestId("sala-de-texto")).toBeInTheDocument();
    expect(screen.getByText("Mural")).toBeInTheDocument();
    expect(screen.getByText("primeira")).toBeInTheDocument();
    expect(screen.getByTestId("campo-do-chat")).toBeInTheDocument();
  });

  it("respects permission to chat", () => {
    abrir({ sala: { podeConversar: false } });
    render(<SalaDeTexto />);
    expect(screen.getByTestId("chat-bloqueado")).toBeInTheDocument();
    expect(screen.queryByTestId("campo-do-chat")).toBeNull();
  });

  it("close the text room using the top button, without leaving the call", async () => {
    abrir();
    render(<SalaDeTexto />);
    await userEvent.click(screen.getByTestId("fechar-sala-de-texto"));
    expect(chat.closeTextRoom).toHaveBeenCalled();
  });

  it("a aba Fixados mostra as mensagens fixadas", async () => {
    abrir({
      chat: { fixados: [mensagem({ id: "f1", texto: "fixada", fixadaEm: 2, fixadaPor: "marina" })] },
    });
    render(<SalaDeTexto />);
    await userEvent.click(screen.getByTestId("aba-fixados"));
    expect(screen.getByText("fixada")).toBeInTheDocument();
  });

  it("the little ball accounts who is online and opens the drawer of those who can see", async () => {
    abrir();
    usePessoas.setState({
      listas: {
        MURAL: [
          { usuario: "marina", online: true },
          { usuario: "zeca", online: false },
        ],
      },
      carregando: {},
      erro: {},
    });
    render(<SalaDeTexto />);

    expect(screen.getByTestId("pessoas-online")).toHaveTextContent("1");
    const gaveta = screen.getByTestId("pessoas-do-canal");
    // Same drawer as the chat bubble, closed until the bubble is clicked.
    expect(gaveta).toHaveClass("chat-drawer");
    expect(gaveta).toHaveAttribute("data-aberta", "false");

    await userEvent.click(screen.getByTestId("botao-pessoas-do-canal"));
    expect(gaveta).toHaveAttribute("data-aberta", "true");
    expect(gaveta).toHaveClass("is-open");
    expect(screen.getByTestId("titulo-quem-enxerga")).toHaveTextContent("Quem enxerga · 1");
    expect(screen.getByTestId("pessoa-MURAL-marina")).toHaveAttribute("data-online", "true");
    expect(screen.getByTestId("pessoa-MURAL-zeca")).toHaveAttribute("data-online", "false");
    // The conversation continues back there: the drawer pushes, it doesn't change the screen.
    expect(screen.getByText("primeira")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("fechar-pessoas-do-canal"));
    expect(gaveta).toHaveAttribute("data-aberta", "false");
  });

  it("Esc fecha a gaveta de quem enxerga", async () => {
    abrir();
    render(<SalaDeTexto />);
    await userEvent.click(screen.getByTestId("botao-pessoas-do-canal"));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByTestId("pessoas-do-canal")).toHaveAttribute("data-aberta", "false");
  });
});
