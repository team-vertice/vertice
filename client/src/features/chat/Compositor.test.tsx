// The autocomplete of `@` in the composer: the list comes from whoever sees the channel,
// arrows choose, Enter completes (instead of send) and Esc closes.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChamada } from "@/stores/chamada";
import { useComandos } from "@/stores/comandos";
import { useChat } from "@/stores/chat";
import { usePessoas } from "@/stores/pessoas";
import { Compositor } from "./Compositor";

vi.mock("@/lib/chat/cliente", () => ({
  enviarTexto: vi.fn(),
  enviarArquivo: vi.fn(),
}));
vi.mock("@/lib/rooms/pessoas", () => ({ pedirPessoas: vi.fn() }));
vi.mock("@/lib/rooms/comandos", () => ({ pedirComandos: vi.fn() }));

const chat = await import("@/lib/chat/cliente");
const pessoas = await import("@/lib/rooms/pessoas");
const comandos = await import("@/lib/rooms/comandos");

const PESSOAS = [
  { usuario: "marina", exibicao: "Marina Costa", online: true },
  { usuario: "zeca", online: true },
];

function abrir(lista = PESSOAS) {
  useChamada.setState({
    modo: "servidor",
    autenticado: true,
    conta: true,
    nome: "eu",
    meuId: "eu",
    sala: null,
    salaDeTexto: null,
    salas: [
      {
        code: "MURAL",
        name: "Mural",
        description: "",
        icon: "✎",
        tipo: "texto",
        count: 1,
        podeConversar: true,
      },
    ],
  });
  useChat.setState({ aberto: true, sala: "MURAL", deFora: false });
  usePessoas.setState({ listas: { MURAL: lista }, carregando: {}, erro: {} });
}

describe("menções no compositor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePessoas.setState({ listas: {}, carregando: {}, erro: {} });
    abrir();
  });

  it("abre a lista ao digitar @ e completa com Enter sem enviar", async () => {
    render(<Compositor />);
    const campo = screen.getByTestId("campo-do-chat");

    await userEvent.type(campo, "oi @ma");

    expect(screen.getByTestId("mencoes")).toBeInTheDocument();
    expect(screen.getByTestId("mencao-marina")).toHaveTextContent("Marina Costa");
    // The list is requested from the server the first time (the channel may not be in the store).
    expect(pessoas.pedirPessoas).toHaveBeenCalledWith("MURAL");

    await userEvent.keyboard("{Enter}");

    expect(campo).toHaveValue("oi @marina ");
    expect(chat.enviarTexto).not.toHaveBeenCalled();
    expect(screen.queryByTestId("mencoes")).toBeNull();
  });

  it("as setas escolhem e o clique também completa", async () => {
    abrir([...PESSOAS, { usuario: "caio", exibicao: "Caio", online: false }]);
    render(<Compositor />);
    const campo = screen.getByTestId("campo-do-chat");

    await userEvent.type(campo, "@");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");

    await userEvent.click(screen.getByTestId("mencao-caio"));
    expect(campo).toHaveValue("@caio ");
  });

  it("Esc fecha a lista e o Enter volta a enviar", async () => {
    render(<Compositor />);
    const campo = screen.getByTestId("campo-do-chat");

    await userEvent.type(campo, "oi @ma");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("mencoes")).toBeNull();

    await userEvent.keyboard("{Enter}");
    expect(chat.enviarTexto).toHaveBeenCalledWith("oi @ma");
  });

  it("sem ninguém na lista, digitar @ não abre nada", async () => {
    abrir([]);
    render(<Compositor />);
    await userEvent.type(screen.getByTestId("campo-do-chat"), "oi @ma");
    expect(screen.queryByTestId("mencoes")).toBeNull();
  });
});

describe("comandos de bot no compositor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePessoas.setState({ listas: {}, carregando: {}, erro: {} });
    useComandos.setState({
      listas: {
        MURAL: [
          {
            id: "b1",
            usuario: "musica",
            exibicao: "Música",
            prefixo: "!",
            comandos: [
              { nome: "tocar", descricao: "toca uma faixa" },
              { nome: "parar" },
            ],
          },
        ],
      },
      carregando: {},
    });
    abrir();
  });

  it("abre a lista no `!` e completa com Enter sem enviar", async () => {
    render(<Compositor />);
    const campo = screen.getByTestId("campo-do-chat");

    await userEvent.type(campo, "!to");

    expect(screen.getByTestId("comandos")).toBeInTheDocument();
    expect(screen.getByTestId("comando-tocar")).toHaveTextContent("!tocar");
    expect(screen.getByTestId("comando-tocar")).toHaveTextContent("toca uma faixa");
    // The list is requested from the server: a bot may have connected since the last time.
    expect(comandos.pedirComandos).toHaveBeenCalledWith("MURAL");

    await userEvent.keyboard("{Enter}");

    expect(campo).toHaveValue("!tocar ");
    expect(chat.enviarTexto).not.toHaveBeenCalled();
    expect(screen.queryByTestId("comandos")).toBeNull();
  });

  it("o clique também completa e mantém o que vinha depois", async () => {
    render(<Compositor />);
    const campo = screen.getByTestId("campo-do-chat");

    await userEvent.type(campo, "!to triste");
    // After the first space there is no more command: the list does not appear.
    expect(screen.queryByTestId("comandos")).toBeNull();

    await userEvent.clear(campo);
    await userEvent.type(campo, "!");
    await userEvent.click(screen.getByTestId("comando-parar"));
    expect(campo).toHaveValue("!parar ");
  });

  it("sem bot no canal, `!` não abre nada", async () => {
    useComandos.setState({ listas: {}, carregando: {} });
    render(<Compositor />);
    await userEvent.type(screen.getByTestId("campo-do-chat"), "!to");
    expect(screen.queryByTestId("comandos")).toBeNull();
  });
});
