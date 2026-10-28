import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChat } from "@/stores/chat";
import { useChamada } from "@/stores/chamada";
import { usePessoas } from "@/stores/pessoas";
import type { MensagemDoChat } from "@/types/chat";
import { BotaoDoChat } from "./BotaoDoChat";
import { GavetaDoChat } from "./GavetaDoChat";

const cliente = vi.hoisted(() => ({
  fixar: vi.fn(),
  apagar: vi.fn(),
  enviarTexto: vi.fn(),
  enviarArquivo: vi.fn(),
  carregarMaisAntigas: vi.fn(),
  fecharChat: vi.fn(),
  urlDoArquivo: (url: string) => `http://srv${url}`,
}));
vi.mock("@/lib/chat/cliente", () => cliente);

vi.mock("@/lib/runtime", () => ({ entrarNaSala: vi.fn() }));
const runtime = await import("@/lib/runtime");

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
const anexo = (name: string, mime: string, tamanho = 2048) => ({
  nome: name,
  mime,
  tamanho,
  url: `/chat/arquivos/${name}`,
});

function abrirCom(messages: MensagemDoChat[]) {
  const chat = useChat.getState();
  chat.entrarNaSala("PATIO");
  chat.aplicarHistorico({
    type: "chat:historico",
    sala: "PATIO",
    antesDe: null,
    mensagens: messages,
    fixados: messages.filter((m) => m.fixadaEm),
    temMais: false,
  });
  chat.abrir();
  chat.escolherAba("mensagens");
  render(<GavetaDoChat />);
}

describe("gaveta do chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePessoas.setState({ listas: {}, carregando: {}, erro: {} });
    useChamada.setState({
      nome: "ana",
      salas: [{ code: "ESTUDIO", name: "Estúdio", description: "", icon: "x", count: 0, participantes: [] }],
    });
  });

  it("mostra cada tipo de item do jeito certo", () => {
    abrirCom([
      item("t", { texto: "olá" }),
      item("i", { tipo: "arquivo", arquivo: anexo("foto.png", "image/png") }),
      item("a", { tipo: "voz", arquivo: anexo("voz.webm", "audio/webm") }),
      item("f", { tipo: "arquivo", arquivo: anexo("musica.mp3", "application/octet-stream") }),
      item("d", { tipo: "arquivo", arquivo: anexo("notas.pdf", "application/pdf") }),
      item("s", { tipo: "arquivo", arquivo: anexo("x.svg", "image/svg+xml") }),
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

  it("clicar na imagem abre o visualizador; ← → navegam; Esc fecha", () => {
    abrirCom([
      item("i1", { tipo: "arquivo", arquivo: anexo("um.png", "image/png") }),
      item("t", { texto: "no meio" }),
      item("i2", { tipo: "arquivo", arquivo: anexo("dois.png", "image/png") }),
    ]);
    fireEvent.click(screen.getByTestId("abrir-imagem-i1"));
    const visor = screen.getByTestId("visualizador-de-imagem");
    expect(visor).toHaveTextContent("1 de 2");
    expect(visor.querySelector(".image-viewer-img")).toHaveAttribute("src", "http://srv/chat/arquivos/um.png");
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(screen.getByTestId("visualizador-de-imagem")).toHaveTextContent("2 de 2");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("visualizador-de-imagem")).toBeNull();
    // Viewer Esc does not close the drawer together.
    expect(useChat.getState().aberto).toBe(true);
  });

  it("link do YouTube vira capa; o player só carrega no clique, sem microfone nem câmera", () => {
    abrirCom([item("y", { texto: "olha https://youtu.be/dQw4w9WgXcQ" })]);
    expect(screen.queryByTestId("youtube-dQw4w9WgXcQ")).toBeNull();
    fireEvent.click(screen.getByTestId("capa-youtube-dQw4w9WgXcQ"));
    const player = screen.getByTestId("youtube-dQw4w9WgXcQ");
    expect(player).toHaveAttribute("src", expect.stringContaining("youtube-nocookie.com/embed/dQw4w9WgXcQ"));
    expect(player.getAttribute("allow")).not.toMatch(/microphone|camera|display-capture/);
  });

  it("markdown: bloco de código colorido com copiar, e links clicáveis", () => {
    abrirCom([item("c", { texto: "veja https://x.org\n```js\nconst a = 1;\n```" })]);
    const link = screen.getByRole("link", { name: "https://x.org" });
    expect(link).toHaveAttribute("target", "_blank");
    const bloco = screen.getByTestId("item-c").querySelector(".chat-code-block");
    expect(bloco).toHaveTextContent("js");
    expect(bloco?.querySelector(".hljs-keyword")).toHaveTextContent("const");
    expect(screen.getByRole("button", { name: "copiar" })).toBeInTheDocument();
  });

  it("com ``` aberto, Enter quebra a linha em vez de enviar", () => {
    abrirCom([]);
    const campo = screen.getByTestId("campo-do-chat");
    fireEvent.change(campo, { target: { value: "```js\nfunction a() {" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(cliente.enviarTexto).not.toHaveBeenCalled();
    fireEvent.change(campo, { target: { value: "```js\nfunction a() {}\n```" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(cliente.enviarTexto).toHaveBeenCalledTimes(1);
  });

  it("prévia de link aparece como cartão quando chega", () => {
    abrirCom([item("p", { texto: "https://exemplo.com/a" })]);
    expect(screen.queryByTestId("previa-de-link")).toBeNull();
    act(() =>
      useChat.getState().aplicarPrevia("p", {
        url: "https://exemplo.com/a",
        titulo: "Um artigo",
        descricao: "sobre algo",
        imagem: "https://exemplo.com/capa.png",
        site: "Exemplo",
      }),
    );
    const cartao = screen.getByTestId("previa-de-link");
    expect(cartao).toHaveAttribute("href", "https://exemplo.com/a");
    expect(cartao).toHaveTextContent("Exemplo");
    expect(cartao).toHaveTextContent("Um artigo");
    expect(cartao.querySelector("img")).toHaveAttribute("referrerpolicy", "no-referrer");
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

  it("só a própria mensagem mostra excluir, e confirma antes de pedir", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    abrirCom([item("minha", { autor: "ana", texto: "minha" }), item("outra", { autor: "bia", texto: "outra" })]);
    expect(screen.getByTestId("apagar-minha")).toBeInTheDocument();
    expect(screen.queryByTestId("apagar-outra")).toBeNull();
    fireEvent.click(screen.getByTestId("apagar-minha"));
    expect(window.confirm).toHaveBeenCalled();
    expect(cliente.apagar).toHaveBeenCalledWith("minha");
  });

  it("se cancelar a confirmação, não exclui", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    abrirCom([item("minha", { autor: "ana", texto: "minha" })]);
    fireEvent.click(screen.getByTestId("apagar-minha"));
    expect(cliente.apagar).not.toHaveBeenCalled();
  });

  it("a exclusão mantém o rastro sem conteúdo nem anexos", () => {
    abrirCom([item("m1", { autor: "ana", texto: "segredo", arquivo: anexo("x.png", "image/png") })]);
    act(() => useChat.getState().aplicarExclusao({ id: "m1", autor: "ana", criadaEm: 1, excluidaEm: 2 }));
    const apagada = screen.getByTestId("item-m1");
    // Just a warning: no one who sent it and no time.
    expect(apagada).toHaveTextContent(/^Mensagem excluída$/);
    expect(apagada.querySelector("time, header")).toBeNull();
    expect(apagada.querySelector("img")).toBeNull();
    expect(apagada.querySelector(".chat-text")).toBeNull();
    expect(screen.queryByTestId("apagar-m1")).toBeNull();
  });

  describe("conversando de fora, sem entrar na chamada", () => {
    function espiar(messages: MensagemDoChat[]) {
      const chat = useChat.getState();
      chat.espiarSala("ESTUDIO");
      chat.aplicarHistorico({
        type: "chat:historico",
        sala: "ESTUDIO",
        antesDe: null,
        mensagens: messages,
        fixados: [],
        temMais: false,
      });
      render(<GavetaDoChat />);
    }

    it("mostra as mensagens e o campo de escrever, com um aviso de que está fora da chamada", () => {
      espiar([item("a", { texto: "oi da sala" })]);
      expect(screen.getByText("oi da sala")).toBeInTheDocument();
      expect(screen.getByTestId("chat-fora-da-chamada")).toHaveTextContent("Estúdio");
      expect(screen.getByTestId("campo-do-chat")).toBeInTheDocument();
      expect(screen.getByLabelText("Anexar arquivo")).toBeInTheDocument();
    });

    it("escreve de fora: a mensagem vai para o chat da sala", () => {
      espiar([]);
      fireEvent.change(screen.getByTestId("campo-do-chat"), { target: { value: "oi de fora" } });
      fireEvent.keyDown(screen.getByTestId("campo-do-chat"), { key: "Enter" });
      expect(cliente.enviarTexto).toHaveBeenCalledWith("oi de fora");
    });

    it("'Entrar na sala' entra na chamada", () => {
      espiar([]);
      fireEvent.click(screen.getByRole("button", { name: "Entrar na sala" }));
      expect(runtime.entrarNaSala).toHaveBeenCalledWith("ESTUDIO");
    });

    it("fixa, exclui a própria mensagem e sobe arquivos, como lá dentro", () => {
      useChamada.setState({ nome: "bia" });
      espiar([item("a", { texto: "da bia", autor: "bia" })]);
      expect(screen.getByTestId("fixar-a")).toBeInTheDocument();
      expect(screen.getByTestId("apagar-a")).toBeInTheDocument();
      const file = new File(["x"], "x.png", { type: "image/png" });
      const gaveta = screen.getByTestId("item-a").closest("aside")!;
      fireEvent.paste(gaveta, { clipboardData: { files: [file] } });
      expect(cliente.enviarArquivo).toHaveBeenCalledTimes(1);
    });

    it("fechar a gaveta deixa de ler a sala (e volta ao chat da própria, se estiver em uma)", () => {
      espiar([]);
      fireEvent.click(screen.getByRole("button", { name: "Fechar chat" }));
      expect(cliente.fecharChat).toHaveBeenCalled();
    });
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

  it("a aba Pessoas lista quem enxerga a sala, online primeiro", () => {
    // Before drawing: the message item and the composer also sign the
    // list (this is where the mentions come from), and change the store after rendering
    // it would be an update outside the act.
    usePessoas.setState({
      listas: {
        PATIO: [
          { usuario: "ana", online: true, cargo: { nome: "DJ", cor: "#c7f277" } },
          { usuario: "zeca", online: false },
        ],
      },
      carregando: {},
      erro: {},
    });
    abrirCom([item("m1", { texto: "comum" })]);
    fireEvent.click(screen.getByTestId("aba-pessoas"));
    expect(screen.getByTestId("pessoa-PATIO-ana")).toHaveAttribute("data-online", "true");
    expect(screen.getByTestId("pessoa-PATIO-zeca")).toHaveAttribute("data-online", "false");
    // The flap changes the body of the drawer: messages and composer leave the scene.
    expect(screen.queryByText("comum")).toBeNull();
    expect(screen.queryByTestId("campo-do-chat")).toBeNull();
  });

  it("colar uma imagem (ou um print) envia como anexo, com nome pelo horário", () => {
    abrirCom([]);
    const print = new File(["png"], "image.png", { type: "image/png" });
    fireEvent.paste(screen.getByTestId("campo-do-chat"), {
      clipboardData: { files: [print], types: ["Files"], getData: () => "" },
    });
    expect(cliente.enviarArquivo).toHaveBeenCalledTimes(1);
    expect(cliente.enviarArquivo).toHaveBeenCalledWith(
      print,
      expect.stringMatching(/^print-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/),
    );
  });

  it("arquivo colado com nome próprio mantém o nome", () => {
    abrirCom([]);
    const foto = new File(["jpg"], "ferias.jpg", { type: "image/jpeg" });
    fireEvent.paste(screen.getByTestId("lista-do-chat"), {
      clipboardData: { files: [foto], types: ["Files"], getData: () => "" },
    });
    expect(cliente.enviarArquivo).toHaveBeenCalledWith(foto, "ferias.jpg");
  });

  it("texto colado continua indo para a caixa de mensagem", () => {
    abrirCom([]);
    fireEvent.paste(screen.getByTestId("campo-do-chat"), {
      clipboardData: { files: [], types: ["text/plain"], getData: () => "oi" },
    });
    expect(cliente.enviarArquivo).not.toHaveBeenCalled();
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

  const drag = (botao: HTMLElement, until: { x: number; y: number }) => {
    fireEvent.pointerDown(botao, { button: 0, clientX: 950, clientY: 600, pointerId: 1 });
    fireEvent.pointerMove(botao, { clientX: 700, clientY: 500, pointerId: 1 });
    fireEvent.pointerMove(botao, { clientX: until.x, clientY: until.y, pointerId: 1 });
    fireEvent.pointerUp(botao, { clientX: until.x, clientY: until.y, pointerId: 1 });
    fireEvent.click(botao);
  };

  it.each([
    // Dropped where the nearest edge is...
    { ate: { x: 120, y: 400 }, lado: "esquerda", posicao: 0.5 },
    { ate: { x: 900, y: 200 }, lado: "direita", posicao: 0.25 },
    { ate: { x: 250, y: 40 }, lado: "topo", posicao: 0.25 },
    { ate: { x: 750, y: 770 }, lado: "baixo", posicao: 0.75 },
  ])("gruda na borda mais próxima ($lado) e não abre a gaveta", ({ ate, lado, posicao }) => {
    render(<BotaoDoChat />);
    const botao = screen.getByTestId("botao-chat");
    drag(botao, ate);
    expect(useChat.getState()).toMatchObject({ lado, posicao, aberto: false });
    expect(botao).toHaveClass(`lado-${lado}`);
  });

  it("solto fora da janela, destaca o chat em vez de mudar de lado", () => {
    render(<BotaoDoChat />);
    drag(screen.getByTestId("botao-chat"), { x: 1100, y: 300 });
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
