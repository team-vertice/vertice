import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChat } from "@/stores/chat";
import type { MensagemDoChat } from "@/types/chat";
import { BotaoDoChat } from "./BotaoDoChat";
import { GavetaDoChat } from "./GavetaDoChat";

const cliente = vi.hoisted(() => ({
  fixar: vi.fn(),
  enviarTexto: vi.fn(),
  enviarArquivo: vi.fn(),
  carregarMaisAntigas: vi.fn(),
  urlDoArquivo: (url: string) => `http://srv${url}`,
}));
vi.mock("@/lib/chat/cliente", () => cliente);

const gravacao = vi.hoisted(() => ({
  parar: vi.fn(async () => new Blob(["voz"], { type: "audio/webm;codecs=opus" })),
  cancelar: vi.fn(),
  mime: "audio/webm",
}));
vi.mock("@/lib/chat/gravador", () => ({ comecarGravacao: vi.fn(async () => gravacao) }));

const item = (id: string, extra: Partial<MensagemDoChat> = {}): MensagemDoChat => ({
  id,
  autor: "bia",
  tipo: "texto",
  texto: null,
  criadaEm: Date.now(),
  fixadaEm: null,
  fixadaPor: null,
  arquivo: null,
  ...extra,
});
const anexo = (nome: string, mime: string, tamanho = 2048) => ({
  nome,
  mime,
  tamanho,
  url: `/chat/arquivos/${nome}`,
});

function abrirCom(mensagens: MensagemDoChat[]) {
  const chat = useChat.getState();
  chat.entrarNaSala("PATIO");
  chat.aplicarHistorico({
    type: "chat:historico",
    sala: "PATIO",
    antesDe: null,
    mensagens,
    fixados: mensagens.filter((m) => m.fixadaEm),
    temMais: false,
  });
  chat.abrir();
  chat.escolherAba("mensagens");
  render(<GavetaDoChat />);
}

describe("gaveta do chat", () => {
  beforeEach(() => vi.clearAllMocks());

  it("mostra cada tipo de item do jeito certo", () => {
    abrirCom([
      item("t", { texto: "olá" }),
      item("i", { tipo: "arquivo", arquivo: anexo("foto.png", "image/png") }),
      item("a", { tipo: "voz", arquivo: anexo("voz.webm", "audio/webm") }),
      item("f", { tipo: "arquivo", arquivo: anexo("notas.pdf", "application/pdf") }),
      item("s", { tipo: "arquivo", arquivo: anexo("x.svg", "image/svg+xml") }),
    ]);
    expect(screen.getByText("olá")).toBeInTheDocument();
    expect(screen.getByAltText("foto.png")).toHaveAttribute("src", "http://srv/chat/arquivos/foto.png");
    expect(screen.getByTestId("item-a").querySelector("audio")).toBeTruthy();
    expect(screen.getByText("mensagem de voz")).toBeInTheDocument();
    const pdf = screen.getByText("notas.pdf").closest("a");
    expect(pdf).toHaveAttribute("download", "notas.pdf");
    expect(pdf).toHaveTextContent("2,0 KB");
    // SVG nunca vira <img>: é baixado como qualquer arquivo.
    expect(screen.getByTestId("item-s").querySelector("img")).toBeNull();
  });

  it("Enter envia; Shift+Enter quebra a linha", () => {
    abrirCom([]);
    const campo = screen.getByTestId("campo-do-chat");
    fireEvent.change(campo, { target: { value: "linha 1" } });
    fireEvent.keyDown(campo, { key: "Enter", shiftKey: true });
    expect(cliente.enviarTexto).not.toHaveBeenCalled();
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(cliente.enviarTexto).toHaveBeenCalledWith("linha 1");
    expect(campo).toHaveValue("");
  });

  it("o alfinete fixa e desafixa", () => {
    abrirCom([item("m1", { texto: "a" }), item("m2", { texto: "b", fixadaEm: 1, fixadaPor: "ana" })]);
    fireEvent.click(screen.getByTestId("fixar-m1"));
    fireEvent.click(screen.getByTestId("fixar-m2"));
    expect(cliente.fixar).toHaveBeenCalledWith("m1", true);
    expect(cliente.fixar).toHaveBeenCalledWith("m2", false);
    expect(screen.getByText("fixado por ana")).toBeInTheDocument();
  });

  it("a aba de fixados mostra só os fixados", () => {
    abrirCom([item("m1", { texto: "comum" }), item("m2", { texto: "importante", fixadaEm: 1 })]);
    fireEvent.click(screen.getByTestId("aba-fixados"));
    expect(screen.getByTestId("aba-fixados")).toHaveTextContent("Fixados · 1");
    expect(screen.getByText("importante")).toBeInTheDocument();
    expect(screen.queryByText("comum")).toBeNull();
  });

  it("gravar e enviar manda a voz de fato", async () => {
    abrirCom([]);
    await act(async () => fireEvent.click(screen.getByTestId("gravar-voz")));
    await act(async () => fireEvent.click(screen.getByTestId("enviar-gravacao")));
    expect(gravacao.cancelar).not.toHaveBeenCalled();
    expect(cliente.enviarArquivo).toHaveBeenCalledWith(
      expect.any(Blob),
      expect.stringMatching(/^voz-.*\.webm$/),
      "voz",
    );
  });
});

describe("botão do chat", () => {
  it("mostra as não lidas e abre a gaveta", () => {
    const chat = useChat.getState();
    chat.entrarNaSala("PATIO");
    chat.fechar();
    chat.receber(item("m1"), { deOutraPessoa: true });
    render(<BotaoDoChat />);
    expect(screen.getByTestId("nao-lidas")).toHaveTextContent("1");
    fireEvent.click(screen.getByTestId("botao-chat"));
    expect(useChat.getState().aberto).toBe(true);
    expect(screen.queryByTestId("nao-lidas")).toBeNull();
  });
});

describe("arrastar o botão do chat", () => {
  beforeEach(() => {
    useChat.getState().entrarNaSala("PATIO");
    useChat.getState().recolher();
    useChat.getState().fechar();
    useChat.getState().posicionar("direita", 0.8);
    Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  });

  const arrastar = (botao: HTMLElement, ate: { x: number; y: number }) => {
    fireEvent.pointerDown(botao, { button: 0, clientX: 950, clientY: 600, pointerId: 1 });
    fireEvent.pointerMove(botao, { clientX: 700, clientY: 500, pointerId: 1 });
    fireEvent.pointerMove(botao, { clientX: ate.x, clientY: ate.y, pointerId: 1 });
    fireEvent.pointerUp(botao, { clientX: ate.x, clientY: ate.y, pointerId: 1 });
    fireEvent.click(botao);
  };

  it.each([
    // Solto onde a borda mais próxima é...
    { ate: { x: 120, y: 400 }, lado: "esquerda", posicao: 0.5 },
    { ate: { x: 900, y: 200 }, lado: "direita", posicao: 0.25 },
    { ate: { x: 250, y: 40 }, lado: "topo", posicao: 0.25 },
    { ate: { x: 750, y: 770 }, lado: "baixo", posicao: 0.75 },
  ])("gruda na borda mais próxima ($lado) e não abre a gaveta", ({ ate, lado, posicao }) => {
    render(<BotaoDoChat />);
    const botao = screen.getByTestId("botao-chat");
    arrastar(botao, ate);
    expect(useChat.getState()).toMatchObject({ lado, posicao, aberto: false });
    expect(botao).toHaveClass(`lado-${lado}`);
  });

  it("solto fora da janela, destaca o chat em vez de mudar de lado", () => {
    render(<BotaoDoChat />);
    arrastar(screen.getByTestId("botao-chat"), { x: 1100, y: 300 });
    expect(useChat.getState()).toMatchObject({ destacado: true, lado: "direita" });
  });

  it("um toque parado continua abrindo", () => {
    render(<BotaoDoChat />);
    const botao = screen.getByTestId("botao-chat");
    fireEvent.pointerDown(botao, { button: 0, clientX: 950, clientY: 600, pointerId: 1 });
    fireEvent.pointerMove(botao, { clientX: 952, clientY: 601, pointerId: 1 });
    fireEvent.pointerUp(botao, { clientX: 952, clientY: 601, pointerId: 1 });
    fireEvent.click(botao);
    expect(useChat.getState().aberto).toBe(true);
    expect(useChat.getState().lado).toBe("direita");
  });

  it.each(["esquerda", "topo", "baixo"] as const)("a gaveta abre do lado do botão (%s)", (lado) => {
    useChat.getState().posicionar(lado, 0.5);
    useChat.getState().abrir();
    render(<GavetaDoChat />);
    expect(screen.getByTestId("gaveta-do-chat")).toHaveClass(`lado-${lado}`);
  });
});
