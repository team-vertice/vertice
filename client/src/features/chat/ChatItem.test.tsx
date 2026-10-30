// The mention in the chat: green in the text and highlighted in the entire message when it is with
// you. The list of who can be mentioned comes from those who view the channel.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { usePessoas } from "@/stores/people";
import type { ChatMessage } from "@/types/chat";
import { ItemDoChat } from "./ChatItem";

vi.mock("@/lib/chat/client", () => ({
  deleteMessage: vi.fn(),
  pin: vi.fn(),
  fileUrl: (url: string) => `http://srv${url}`,
}));

const QUEM_VE = [
  { usuario: "marina", exibicao: "Marina Costa", online: true },
  { usuario: "zeca", exibicao: "zeca", online: true },
];

const mensagem = (text: string): ChatMessage => ({
  id: "m1",
  autor: "marina",
  tipo: "texto",
  texto: text,
  criadaEm: 1,
  fixadaEm: null,
  fixadaPor: null,
  arquivo: null,
});

function abrir(text: string, { sou = "zeca" } = {}) {
  useCall.setState({
    nome: sou === "zeca" ? "zeca" : "Marina Costa",
    perfil: {
      id: `conta-${sou}`,
      usuario: sou,
      exibicao: sou === "zeca" ? "zeca" : "Marina Costa",
      dono: false,
      convidado: false,
      cargos: [],
      permissoes: [],
    },
  });
  useChat.setState({ sala: "PATIO" });
  usePessoas.setState({
    listas: { PATIO: QUEM_VE },
    carregando: {},
    erro: {},
  });
  render(<ItemDoChat mensagem={mensagem(text)} />);
}

describe("mention in chat", () => {
  beforeEach(() => {
    usePessoas.setState({ listas: {}, carregando: {}, erro: {} });
  });

  it("colors the mention of another person green, without highlighting the message", () => {
    abrir("oi @marina, tudo bem?");
    const realce = screen.getByTestId("mencao-no-texto-outro");
    expect(realce).toHaveTextContent("@marina");
    expect(screen.getByTestId("item-m1")).not.toHaveAttribute("data-mencao");
  });

  it("the mention of me is highlighted, and the whole message too", () => {
    abrir("@zeca olha isso");
    expect(screen.getByTestId("mencao-no-texto-minha")).toHaveTextContent("@zeca");
    expect(screen.getByTestId("item-m1")).toHaveAttribute("data-mencao", "sim");
  });

  it("handwritten display name also sticks with me", () => {
    abrir("@marina costa oi", { sou: "marina" });
    expect(screen.getByTestId("item-m1")).toHaveAttribute("data-mencao", "sim");
  });

  it("whoever is not in the channel (or a loose @) remains as regular text", () => {
    abrir("oi @ninguem e @");
    expect(screen.queryByTestId("mencao-no-texto-outro")).toBeNull();
    expect(screen.getByTestId("item-m1")).not.toHaveAttribute("data-mencao");
  });

  it("nothing is mentioned inside the code", () => {
    abrir("veja `@marina`");
    expect(screen.queryByTestId("mencao-no-texto-outro")).toBeNull();
  });
});

describe("bot badge", () => {
  const doBot = (): ChatMessage => ({
    ...mensagem("tocando agora"),
    autor: "Rádio",
    autorId: "bot-1",
    autorBot: true,
  });

  it("bot message shows BOT next to name", () => {
    render(<ItemDoChat mensagem={doBot()} />);
    expect(screen.getByTestId("bot-m1")).toHaveTextContent("BOT");
  });

  it("message from person does not show badge", () => {
    render(<ItemDoChat mensagem={mensagem("oi")} />);
    expect(screen.queryByTestId("bot-m1")).toBeNull();
  });
});
