// The autocomplete of `@` in the composer: the list comes from whoever sees the channel,
// arrows choose, Enter completes (instead of send) and Esc closes.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useCommands } from "@/stores/commands";
import { useChat } from "@/stores/chat";
import { usePeople } from "@/stores/people";
import { Compositor } from "./Composer";

vi.mock("@/lib/chat/client", () => ({
  sendText: vi.fn(),
  uploadFile: vi.fn(),
}));
vi.mock("@/lib/rooms/people", () => ({ requestPeople: vi.fn() }));
vi.mock("@/lib/rooms/commands", () => ({ pedirComandos: vi.fn() }));

const chat = await import("@/lib/chat/client");
const people = await import("@/lib/rooms/people");
const comandos = await import("@/lib/rooms/commands");

const PEOPLE = [
  { usuario: "marina", exibicao: "Marina Costa", online: true },
  { usuario: "zeca", online: true },
];

function open(list = PEOPLE) {
  useCall.setState({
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
  usePeople.setState({ listas: { MURAL: list }, carregando: {}, erro: {} });
}

describe("mentions in the composer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePeople.setState({ listas: {}, carregando: {}, erro: {} });
    open();
  });

  it("opens the list by typing @ and completes with Enter without sending", async () => {
    render(<Compositor />);
    const campo = screen.getByTestId("campo-do-chat");

    await userEvent.type(campo, "oi @ma");

    expect(screen.getByTestId("mencoes")).toBeInTheDocument();
    expect(screen.getByTestId("mencao-marina")).toHaveTextContent("Marina Costa");
    // The list is requested from the server the first time (the channel may not be in the store).
    expect(people.requestPeople).toHaveBeenCalledWith("MURAL");

    await userEvent.keyboard("{Enter}");

    expect(campo).toHaveValue("oi @marina ");
    expect(chat.sendText).not.toHaveBeenCalled();
    expect(screen.queryByTestId("mencoes")).toBeNull();
  });

  it("the arrows choose and the click also completes", async () => {
    open([...PEOPLE, { usuario: "caio", exibicao: "Caio", online: false }]);
    render(<Compositor />);
    const campo = screen.getByTestId("campo-do-chat");

    await userEvent.type(campo, "@");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");

    await userEvent.click(screen.getByTestId("mencao-caio"));
    expect(campo).toHaveValue("@caio ");
  });

  it("Esc closes the list and Enter sends again", async () => {
    render(<Compositor />);
    const campo = screen.getByTestId("campo-do-chat");

    await userEvent.type(campo, "oi @ma");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("mencoes")).toBeNull();

    await userEvent.keyboard("{Enter}");
    expect(chat.sendText).toHaveBeenCalledWith("oi @ma");
  });

  it("with no one on the list, typing @ doesn't open anything", async () => {
    open([]);
    render(<Compositor />);
    await userEvent.type(screen.getByTestId("campo-do-chat"), "oi @ma");
    expect(screen.queryByTestId("mencoes")).toBeNull();
  });
});

describe("comandos de bot no compositor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePeople.setState({ listas: {}, carregando: {}, erro: {} });
    useCommands.setState({
      listas: {
        MURAL: [
          {
            id: "b1",
            usuario: "musica",
            exibicao: "Música",
            prefix: "!",
            comandos: [
              { nome: "tocar", descricao: "toca uma faixa" },
              { nome: "parar" },
            ],
          },
        ],
      },
      carregando: {},
    });
    open();
  });

  it("asks for the room commands as soon as the chat opens", () => {
    render(<Compositor />);
    expect(comandos.pedirComandos).toHaveBeenCalledWith("MURAL");
  });

  it("asks again when a prefix is typed with an empty store", async () => {
    vi.clearAllMocks();
    useCommands.setState({ listas: {}, carregando: {} });
    render(<Compositor />);
    await userEvent.type(screen.getByTestId("campo-do-chat"), "!");
    expect(comandos.pedirComandos).toHaveBeenCalledWith("MURAL");
  });

  it("opens the list at `!` and completes with Enter without sending", async () => {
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
    expect(chat.sendText).not.toHaveBeenCalled();
    expect(screen.queryByTestId("comandos")).toBeNull();
  });

  it("the click also completes and maintains what came after", async () => {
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

  it("without bot in the channel, `!` doesn’t open anything", async () => {
    useCommands.setState({ listas: {}, carregando: {} });
    render(<Compositor />);
    await userEvent.type(screen.getByTestId("campo-do-chat"), "!to");
    expect(screen.queryByTestId("comandos")).toBeNull();
  });
});
