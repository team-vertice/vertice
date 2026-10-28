import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { usePessoas } from "@/stores/pessoas";
import type { MensagemDoChat } from "@/types/chat";
import type { Sala } from "@/types/signaling";
import { SalaDeTexto } from "./SalaDeTexto";

vi.mock("@/lib/chat/cliente", () => ({ fecharSalaDeTexto: vi.fn() }));
const chat = await import("@/lib/chat/cliente");

const SALA: Sala = {
  code: "MURAL",
  name: "Mural",
  description: "sala de texto",
  icon: "✎",
  tipo: "texto",
  podeConversar: true,
};

const mensagem = (extra: Partial<MensagemDoChat> = {}): MensagemDoChat => ({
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

function abrir({ sala = {}, chat = {} }: { sala?: Partial<Sala>; chat?: object } = {}) {
  useChamada.setState({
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

describe("sala de texto", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePessoas.setState({ listas: {}, carregando: {}, erro: {} });
  });

  it("mostra o chat no centro, com o nome da sala e o compositor", () => {
    abrir();
    render(<SalaDeTexto />);
    expect(screen.getByTestId("sala-de-texto")).toBeInTheDocument();
    expect(screen.getByText("Mural")).toBeInTheDocument();
    expect(screen.getByText("primeira")).toBeInTheDocument();
    expect(screen.getByTestId("campo-do-chat")).toBeInTheDocument();
  });

  it("respeita a permissão de conversar", () => {
    abrir({ sala: { podeConversar: false } });
    render(<SalaDeTexto />);
    expect(screen.getByTestId("chat-bloqueado")).toBeInTheDocument();
    expect(screen.queryByTestId("campo-do-chat")).toBeNull();
  });

  it("fecha a sala de texto pelo botão do topo, sem sair da chamada", async () => {
    abrir();
    render(<SalaDeTexto />);
    await userEvent.click(screen.getByTestId("fechar-sala-de-texto"));
    expect(chat.fecharSalaDeTexto).toHaveBeenCalled();
  });

  it("a aba Fixados mostra as mensagens fixadas", async () => {
    abrir({
      chat: { fixados: [mensagem({ id: "f1", texto: "fixada", fixadaEm: 2, fixadaPor: "marina" })] },
    });
    render(<SalaDeTexto />);
    await userEvent.click(screen.getByTestId("aba-fixados"));
    expect(screen.getByText("fixada")).toBeInTheDocument();
  });

  it("a bolinha conta quem está online e abre a gaveta de quem enxerga", async () => {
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
