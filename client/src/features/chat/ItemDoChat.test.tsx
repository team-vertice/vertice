// The mention in the chat: green in the text and highlighted in the entire message when it is with
// you. The list of who can be mentioned comes from those who view the channel.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { usePessoas } from "@/stores/pessoas";
import type { MensagemDoChat } from "@/types/chat";
import { ItemDoChat } from "./ItemDoChat";

vi.mock("@/lib/chat/cliente", () => ({
  apagar: vi.fn(),
  fixar: vi.fn(),
  urlDoArquivo: (url: string) => `http://srv${url}`,
}));

const QUEM_VE = [
  { usuario: "marina", exibicao: "Marina Costa", online: true },
  { usuario: "zeca", exibicao: "zeca", online: true },
];

const mensagem = (text: string): MensagemDoChat => ({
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
  useChamada.setState({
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

describe("menção no chat", () => {
  beforeEach(() => {
    usePessoas.setState({ listas: {}, carregando: {}, erro: {} });
  });

  it("pinta de verde a menção a outra pessoa, sem destacar a mensagem", () => {
    abrir("oi @marina, tudo bem?");
    const realce = screen.getByTestId("mencao-no-texto-outro");
    expect(realce).toHaveTextContent("@marina");
    expect(screen.getByTestId("item-m1")).not.toHaveAttribute("data-mencao");
  });

  it("a menção a mim fica em evidência, e a mensagem inteira também", () => {
    abrir("@zeca olha isso");
    expect(screen.getByTestId("mencao-no-texto-minha")).toHaveTextContent("@zeca");
    expect(screen.getByTestId("item-m1")).toHaveAttribute("data-mencao", "sim");
  });

  it("nome de exibição escrito à mão também me marca", () => {
    abrir("@marina costa oi", { sou: "marina" });
    expect(screen.getByTestId("item-m1")).toHaveAttribute("data-mencao", "sim");
  });

  it("quem não está no canal (ou um @ solto) fica como texto comum", () => {
    abrir("oi @ninguem e @");
    expect(screen.queryByTestId("mencao-no-texto-outro")).toBeNull();
    expect(screen.getByTestId("item-m1")).not.toHaveAttribute("data-mencao");
  });

  it("dentro de código nada é menção", () => {
    abrir("veja `@marina`");
    expect(screen.queryByTestId("mencao-no-texto-outro")).toBeNull();
  });
});

describe("selo de bot", () => {
  const doBot = (): MensagemDoChat => ({
    ...mensagem("tocando agora"),
    autor: "Rádio",
    autorId: "bot-1",
    autorBot: true,
  });

  it("mensagem de bot mostra BOT ao lado do nome", () => {
    render(<ItemDoChat mensagem={doBot()} />);
    expect(screen.getByTestId("bot-m1")).toHaveTextContent("BOT");
  });

  it("mensagem de pessoa não mostra selo", () => {
    render(<ItemDoChat mensagem={mensagem("oi")} />);
    expect(screen.queryByTestId("bot-m1")).toBeNull();
  });
});
