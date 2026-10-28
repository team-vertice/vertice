import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARMAZENAMENTO } from "@/config";
import { i18n } from "@/i18n";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { useGrupos } from "@/stores/grupos";
import type { SalaResumo } from "@/types/signaling";
import { BarraLateral } from "./BarraLateral";

vi.mock("@/lib/runtime", () => ({ entrarNaSala: vi.fn() }));
vi.mock("@/lib/chat/cliente", () => ({ abrirSalaDeTexto: vi.fn(), espiarChat: vi.fn() }));
vi.mock("@/features/call/MedidorDePing", () => ({ MedidorDePing: () => null }));
const runtime = await import("@/lib/runtime");
const cliente = await import("@/lib/chat/cliente");

const pessoa = (id: string, name: string, extra = {}) => ({
  id,
  name,
  account: false,
  muted: false,
  screenSharing: false,
  deafened: false,
  ...extra,
});
const salas: SalaResumo[] = [
  {
    code: "PATIO",
    name: "Pátio",
    description: "",
    icon: "⌁",
    count: 3,
    gerenciar: true,
    participantes: [
      pessoa("1", "ana"),
      pessoa("2", "bia", { muted: true }),
      pessoa("3", "caio", { deafened: true, muted: true, screenSharing: true }),
    ],
  },
  { code: "ESTUDIO", name: "Estúdio", description: "", icon: "◐", count: 0, participantes: [] },
  { code: "COFRE", name: "Cofre", description: "", icon: "🔒", count: 2, protegida: true, participantes: [] },
  {
    code: "MURAL",
    name: "Mural",
    description: "",
    icon: "✎",
    tipo: "texto",
    count: 0,
    participantes: [],
  },
];

const montar = (
  aoGerenciarSala: (codigo: string) => void = () => {},
  aoGerenciarGrupo: (grupo: { id: string; nome: string }) => void = () => {},
) =>
  render(
    <BarraLateral
      aoAbrirConta={() => {}}
      aoCriarSala={() => {}}
      aoGerenciarSala={aoGerenciarSala}
      aoGerenciarGrupo={aoGerenciarGrupo}
    />,
  );

/**
 * Layout with fixed ids: everyday groups, with voice and text already separated.
 */
const LAYOUT = {
  grupos: [
    { id: "g-voz", nome: "Salas de voz", salas: ["PATIO", "ESTUDIO", "COFRE"] },
    { id: "g-texto", nome: "Canais de texto", salas: ["MURAL"] },
  ],
  soltas: [] as string[],
};

/**
 * Layout that went to the server (here, to the local cache).
 */
const leituraDeLayout = () =>
  JSON.parse(localStorage.getItem(ARMAZENAMENTO.gruposDasSalas) ?? "{}") as {
    grupos: { id: string; nome: string; salas: string[] }[];
    soltas: string[];
  };

const salasDoGrupo = (indice: number) => leituraDeLayout().grupos[indice]?.salas ?? [];

/**
 * Center of simulated range of a room (or any target with date code).
 */
const centro = (codigo: string) => {
  const caixa = document!.querySelector(`[data-codigo="${codigo}"]`)!.getBoundingClientRect();
  return caixa.top + (caixa.bottom - caixa.top) / 2;
};

/**
 * jsdom doesn't measure anything: each line becomes a 40 px strip, in the order of DOM.
 */
const simularAlturas = () => {
  const linhas = [
    ...document.querySelectorAll<HTMLElement>(
      ".room-item, .room-group-title, .room-group-vazio",
    ),
  ];
  linhas.forEach((linha, indice) => {
    linha.getBoundingClientRect = () =>
      ({
        top: indice * 40,
        bottom: indice * 40 + 38,
        height: 38,
        left: 0,
        right: 200,
        width: 200,
        x: 0,
        y: indice * 40,
        toJSON: () => ({}),
      }) as DOMRect;
  });
};

/**
 * jsdom doesn't measure anything: each group becomes a block of 200 px, in the order of DOM.
 */
const simularGrupos = () => {
  const groups = [...document.querySelectorAll<HTMLElement>(".room-group[data-grupo]")];
  groups.forEach((group, indice) => {
    group.getBoundingClientRect = () =>
      ({
        top: indice * 200,
        bottom: indice * 200 + 200,
        height: 200,
        left: 0,
        right: 200,
        width: 200,
        x: 0,
        y: indice * 200,
        toJSON: () => ({}),
      }) as DOMRect;
  });
};

describe("lista de salas com participantes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useGrupos.setState({ layout: LAYOUT, podeEditar: true, recebido: true });
    useChamada.setState({ modo: "servidor", salas, sala: null, nome: "ana", meuId: "1" });
    useChat.setState({ deFora: false, sala: null });
  });

  it("cada sala lista quem está nela, com o estado de cada um", () => {
    montar();
    const list = screen.getByTestId("participantes-PATIO");
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("ana"),
      expect.stringContaining("bia"),
      expect.stringContaining("caio"),
    ]);
    expect(within(list).getByText("(você)")).toBeInTheDocument();
    expect(screen.getByTestId("participante-PATIO-2")).toHaveAttribute("data-estado", "mudo");
    expect(screen.getByTestId("participante-PATIO-3")).toHaveAttribute("data-estado", "surdo transmitindo");
    expect(screen.getByTestId("participante-PATIO-1")).toHaveAttribute("data-estado", "");
    expect(screen.queryByTestId("participantes-ESTUDIO")).toBeNull();
  });

  it("sala de texto é canal: sem participantes e sem ícone de ler de fora", () => {
    montar();
    expect(screen.queryByTestId("participantes-MURAL")).toBeNull();
    expect(screen.queryByTestId("chat-da-sala-MURAL")).toBeNull();
  });

  it("desenha os grupos com o mesmo tipo de linha, misturando voz e texto", () => {
    montar();
    expect(screen.getByText("Salas de voz")).toBeInTheDocument();
    expect(screen.getByText("Canais de texto")).toBeInTheDocument();

    const voice = document.querySelector('[data-grupo="g-voz"]') as HTMLElement;
    const text = document.querySelector('[data-grupo="g-texto"]') as HTMLElement;
    expect(within(voice).getByTestId("sala-PATIO")).toBeInTheDocument();
    expect(within(voice).queryByTestId("sala-MURAL")).toBeNull();
    expect(within(text).getByTestId("sala-MURAL")).toBeInTheDocument();

    // Text channel: "#" dashed and uncounted; voice room: icon and pill.
    const canal = screen.getByTestId("sala-MURAL");
    expect(canal.querySelector(".room-glyph")).toHaveTextContent("#");
    expect(canal.querySelector(".room-glyph")).toHaveClass("is-texto");
    expect(canal.querySelector(".room-count")).toBeNull();

    expect(screen.getByTestId("sala-PATIO").querySelector(".room-glyph")).toHaveTextContent("⌁");
    expect(screen.getByTestId("sala-PATIO").querySelector(".room-count")).toHaveClass("is-cheia");
    expect(screen.getByTestId("sala-ESTUDIO").querySelector(".room-count")).not.toHaveClass(
      "is-cheia",
    );
  });

  it("sala que não está no layout aparece em Sem grupo", () => {
    useChamada.setState({
      salas: [
        ...salas,
        { code: "NOVA", name: "Nova", description: "", icon: "✦", count: 0 },
      ],
    });
    montar();
    const semGrupo = document.querySelector('[data-grupo="sem-grupo"]') as HTMLElement;
    expect(semGrupo).not.toBeNull();
    expect(within(semGrupo).getByTestId("sala-NOVA")).toBeInTheDocument();
    expect(screen.getByText("Sem grupo")).toBeInTheDocument();
  });

  it("arrastar a alça põe a sala no lugar da outra, dentro do grupo", () => {
    montar();
    simularAlturas();
    const alca = screen.getByTestId("alca-ESTUDIO");
    const patio = document.querySelector('[data-codigo="PATIO"]')!.getBoundingClientRect();
    fireEvent.pointerDown(alca, { button: 0, pointerId: 1, clientY: centro("ESTUDIO") });
    fireEvent.pointerMove(document.body, { pointerId: 1, clientY: patio.top + 4 });
    fireEvent.pointerUp(document.body, { pointerId: 1, clientY: patio.top + 4 });

    expect(salasDoGrupo(0)).toEqual(["ESTUDIO", "PATIO", "COFRE"]);
    expect(
      [...document.querySelectorAll(".room-item")].map((i) => i.getAttribute("data-codigo")).slice(0, 2),
    ).toEqual(["ESTUDIO", "PATIO"]);
    // Dragging does not enter the room or open the chat.
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
    expect(cliente.espiarChat).not.toHaveBeenCalled();
  });

  it("arrastar para outro grupo mistura voz e texto", () => {
    montar();
    simularAlturas();
    const alca = screen.getByTestId("alca-MURAL");
    const patio = document.querySelector('[data-codigo="PATIO"]')!.getBoundingClientRect();
    fireEvent.pointerDown(alca, { button: 0, pointerId: 1, clientY: centro("MURAL") });
    fireEvent.pointerMove(document.body, { pointerId: 1, clientY: patio.top + 4 });
    fireEvent.pointerUp(document.body, { pointerId: 1, clientY: patio.top + 4 });

    const layout = leituraDeLayout();
    expect(layout.grupos[0]?.salas).toEqual(["MURAL", "PATIO", "ESTUDIO", "COFRE"]);
    expect(layout.grupos[1]?.salas).toEqual([]);
    const voice = document.querySelector('[data-grupo="g-voz"]') as HTMLElement;
    expect(within(voice).getByTestId("sala-MURAL")).toBeInTheDocument();
  });

  it("as setas na alça sobem e descem a sala; Ctrl muda de grupo", () => {
    montar();
    const alca = screen.getByTestId("alca-ESTUDIO");
    fireEvent.keyDown(alca, { key: "ArrowUp" });
    expect(salasDoGrupo(0)).toEqual(["ESTUDIO", "PATIO", "COFRE"]);

    fireEvent.keyDown(alca, { key: "ArrowDown" });
    expect(salasDoGrupo(0)).toEqual(["PATIO", "ESTUDIO", "COFRE"]);

    // Ctrl+↓ takes you to the next group at the end.
    fireEvent.keyDown(alca, { key: "ArrowDown", ctrlKey: true });
    expect(salasDoGrupo(1)).toEqual(["MURAL", "ESTUDIO"]);
  });

  it("servidor sem grupos: quem organiza manda o layout que está na tela", () => {
    useGrupos.setState({ layout: null, podeEditar: true, recebido: true });
    montar();
    // Default groups exist on the screen and go to the server — they are where the
    // rooms will be able to inherit permissions.
    expect(leituraDeLayout().grupos.map((group) => group.id)).toHaveLength(2);
    expect(leituraDeLayout().grupos[0]?.salas.length).toBeGreaterThan(0);
  });

  it("visitante não manda layout nenhum ao servidor", () => {
    useGrupos.setState({ layout: null, podeEditar: false, recebido: true });
    montar();
    expect(localStorage.getItem(ARMAZENAMENTO.gruposDasSalas)).toBeNull();
  });

  it("a engrenagem do grupo abre as permissões do grupo", () => {
    const aoGerenciarGrupo = vi.fn();
    montar(() => {}, aoGerenciarGrupo);
    fireEvent.click(screen.getByTestId("permissoes-do-grupo-g-voz"));
    expect(aoGerenciarGrupo).toHaveBeenCalledWith({ id: "g-voz", nome: "Salas de voz" });
  });

  it("as setas na alça do grupo sobem e descem a categoria inteira", () => {
    montar();
    const alca = screen.getByTestId("mover-grupo-g-texto");
    fireEvent.keyDown(alca, { key: "ArrowUp" });
    expect(leituraDeLayout().grupos.map((group) => group.id)).toEqual([
      "g-texto",
      "g-voz",
    ]);
    // The rooms go together: nothing changes within each group.
    expect(salasDoGrupo(0)).toEqual(["MURAL"]);
    expect(salasDoGrupo(1)).toEqual(["PATIO", "ESTUDIO", "COFRE"]);

    fireEvent.keyDown(alca, { key: "ArrowDown" });
    expect(leituraDeLayout().grupos.map((group) => group.id)).toEqual([
      "g-voz",
      "g-texto",
    ]);
  });

  it("arrastar a alça do grupo troca a ordem dos grupos, sem mexer nas salas", () => {
    montar();
    simularGrupos();
    const alca = screen.getByTestId("mover-grupo-g-texto");
    fireEvent.pointerDown(alca, { button: 0, clientY: 300 });
    // Pointer in the middle of the first group: the second enters before it.
    fireEvent.pointerMove(window, { clientY: 20 });
    fireEvent.pointerUp(window);
    expect(leituraDeLayout().grupos.map((group) => group.id)).toEqual([
      "g-texto",
      "g-voz",
    ]);
    expect(salasDoGrupo(0)).toEqual(["MURAL"]);
    expect(salasDoGrupo(1)).toEqual(["PATIO", "ESTUDIO", "COFRE"]);
  });

  it("a sala cujo chat está aberto fica em evidência, mesmo vazia", () => {
    useChat.setState({ deFora: true, sala: "ESTUDIO" });
    montar();
    expect(screen.getByTestId("sala-ESTUDIO").closest(".room-row")).toHaveClass("active");
    expect(screen.getByTestId("chat-da-sala-ESTUDIO")).toHaveClass("is-lendo");
    expect(screen.getByTestId("chat-da-sala-ESTUDIO")).toHaveAttribute(
      "title",
      "Chat de Estúdio aberto na lateral",
    );
    expect(screen.getByTestId("sala-PATIO").closest(".room-row")).not.toHaveClass("active");
  });

  it("sala da chamada e sala lida ficam as duas em evidência", () => {
    useChamada.setState({
      sala: { code: "PATIO", name: "Pátio", description: "", icon: "⌁", tipo: "voz" },
    });
    useChat.setState({ deFora: true, sala: "ESTUDIO" });
    montar();
    expect(screen.getByTestId("sala-PATIO").closest(".room-row")).toHaveClass("active");
    expect(screen.getByTestId("sala-ESTUDIO").closest(".room-row")).toHaveClass("active");
    expect(screen.getByTestId("chat-da-sala-PATIO")).not.toHaveClass("is-lendo");
  });

  it("cria, renomeia e remove grupos", () => {
    montar();
    fireEvent.click(screen.getByTestId("novo-grupo"));
    const campo = screen.getByLabelText("Nome do grupo") as HTMLInputElement;
    expect(campo.value).toBe("Novo grupo");
    fireEvent.change(campo, { target: { value: "Música" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(screen.getByText("Música")).toBeInTheDocument();
    expect(leituraDeLayout().grupos.map((group) => group.nome)).toEqual([
      "Salas de voz",
      "Canais de texto",
      "Música",
    ]);

    const voice = screen.getByText("Salas de voz").closest(".room-group") as HTMLElement;
    fireEvent.click(within(voice).getByLabelText("Renomear Salas de voz"));
    const renomear = screen.getByLabelText("Nome do grupo") as HTMLInputElement;
    fireEvent.change(renomear, { target: { value: "Conversas" } });
    fireEvent.keyDown(renomear, { key: "Enter" });
    expect(screen.getByText("Conversas")).toBeInTheDocument();

    const text = screen.getByText("Canais de texto").closest(".room-group") as HTMLElement;
    fireEvent.click(within(text).getByLabelText("Remover Canais de texto"));
    expect(screen.queryByText("Canais de texto")).toBeNull();
    // Without the group, the room does not disappear: it goes to "No group".
    const semGrupo = document.querySelector('[data-grupo="sem-grupo"]') as HTMLElement;
    expect(within(semGrupo).getByTestId("sala-MURAL")).toBeInTheDocument();
  });

  it("recolher o grupo esconde as salas sem apagar nada", () => {
    montar();
    const voice = document.querySelector('[data-grupo="g-voz"]') as HTMLElement;
    fireEvent.click(within(voice).getByRole("button", { name: "Recolher Salas de voz" }));
    expect(screen.queryByTestId("sala-PATIO")).toBeNull();
    fireEvent.click(within(voice).getByRole("button", { name: "Abrir Salas de voz" }));
    expect(screen.getByTestId("sala-PATIO")).toBeInTheDocument();
  });

  it("quem não é Dono nem Administrador só olha: sem alça e sem os controles do grupo", () => {
    useGrupos.setState({ layout: LAYOUT, podeEditar: false, recebido: true });
    montar();
    expect(screen.queryByTestId("alca-PATIO")).toBeNull();
    expect(screen.queryByTestId("novo-grupo")).toBeNull();
    expect(screen.queryByLabelText("Renomear Salas de voz")).toBeNull();
    expect(screen.queryByLabelText("Remover Canais de texto")).toBeNull();
    expect(screen.queryByTestId("permissoes-do-grupo-g-voz")).toBeNull();
    expect(screen.queryByTestId("mover-grupo-g-voz")).toBeNull();
    // The list is still there, and collecting the group is up to those who look.
    expect(screen.getByTestId("sala-PATIO")).toBeInTheDocument();
    const voice = document.querySelector('[data-grupo="g-voz"]') as HTMLElement;
    fireEvent.click(within(voice).getByRole("button", { name: "Recolher Salas de voz" }));
    expect(screen.queryByTestId("sala-PATIO")).toBeNull();
  });

  it("grupo vazio mostra um alvo para o arraste", () => {
    useGrupos.setState({
      layout: { grupos: [...LAYOUT.grupos, { id: "g-vazio", nome: "Vazio", salas: [] }], soltas: [] },
      podeEditar: true,
      recebido: true,
    });
    montar();
    expect(screen.getByTestId("grupo-vazio-g-vazio")).toHaveTextContent(
      "Arraste uma sala para cá",
    );
  });

  it("no modo local, visitante não organiza e conta criada no app organiza", () => {
    // Before the server response, the right comes from the profile.
    useGrupos.setState({ layout: LAYOUT, podeEditar: false, recebido: false });
    useChamada.setState({ modo: "local", conta: false });
    montar();
    expect(screen.queryByTestId("alca-PATIO")).toBeNull();
    expect(screen.queryByTestId("novo-grupo")).toBeNull();
  });

  it("no modo local, a conta criada no app pode organizar", () => {
    useGrupos.setState({ layout: LAYOUT, podeEditar: false, recebido: false });
    useChamada.setState({ modo: "local", conta: true });
    montar();
    expect(screen.getByTestId("alca-PATIO")).toBeInTheDocument();
    expect(screen.getByTestId("novo-grupo")).toBeInTheDocument();
  });

  it("clicar na sala de texto abre o canal, sem entrar na chamada", () => {
    montar();
    fireEvent.click(screen.getByTestId("sala-MURAL"));
    expect(cliente.abrirSalaDeTexto).toHaveBeenCalledWith("MURAL");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("sala com senha: só a quantidade, sem lista e sem ícone do chat", () => {
    montar();
    expect(screen.getByTestId("sala-COFRE")).toHaveTextContent("2");
    expect(screen.queryByTestId("participantes-COFRE")).toBeNull();
    expect(screen.queryByTestId("chat-da-sala-COFRE")).toBeNull();
  });

  it("o ícone abre o chat da sala sem entrar nela", () => {
    montar();
    fireEvent.click(screen.getByTestId("chat-da-sala-ESTUDIO"));
    expect(cliente.espiarChat).toHaveBeenCalledWith("ESTUDIO");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("a engrenagem de permissões só aparece em sala gerenciável", () => {
    const aoGerenciarSala = vi.fn();
    montar(aoGerenciarSala);
    expect(screen.queryByTestId("permissoes-da-sala-ESTUDIO")).toBeNull();
    fireEvent.click(screen.getByTestId("permissoes-da-sala-PATIO"));
    expect(aoGerenciarSala).toHaveBeenCalledWith("PATIO");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("clicar na sala continua entrando", () => {
    montar();
    fireEvent.click(screen.getByTestId("sala-PATIO"));
    expect(runtime.entrarNaSala).toHaveBeenCalledWith("PATIO");
    expect(cliente.espiarChat).not.toHaveBeenCalled();
  });

  it("o botão de recolher fica na linha da sala, não dentro da lista", () => {
    montar();
    const linha = screen.getByTestId("recolher-participantes-PATIO").closest(".room-row");
    expect(linha).not.toBeNull();
    expect(linha).toContainElement(screen.getByTestId("sala-PATIO"));
    expect(screen.getByTestId("participantes-PATIO").closest(".room-row")).toBeNull();
  });

  it("recolher a lista de participantes esconde só ela, e a sala segue clicável", () => {
    montar();
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    expect(screen.queryByTestId("participantes-PATIO")).toBeNull();
    expect(screen.getByTestId("recolher-participantes-PATIO")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByTestId("sala-PATIO"));
    expect(runtime.entrarNaSala).toHaveBeenCalledWith("PATIO");
  });

  it("expandir de novo mostra a lista, e o estado fica guardado no navegador", () => {
    montar();
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    expect(screen.getByTestId("participantes-PATIO")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    expect(JSON.parse(localStorage.getItem("vertice-participantes-recolhidos") ?? "[]")).toEqual(["PATIO"]);
  });

  it("a escolha sobrevive a remontar a barra (recarregar a página)", () => {
    localStorage.setItem("vertice-participantes-recolhidos", JSON.stringify(["PATIO"]));
    montar();
    expect(screen.queryByTestId("participantes-PATIO")).toBeNull();
  });

  it("troca os textos de interface sem mexer no contrato de data-estado", async () => {
    await i18n.changeLanguage("en");
    montar();

    expect(screen.getByText("Your rooms")).toBeInTheDocument();
    expect(screen.getByLabelText("Main navigation")).toBeInTheDocument();
    expect(within(screen.getByTestId("participantes-PATIO")).getByText("(you)")).toBeInTheDocument();
    // The CSS reads this attribute; it is not interface text and is stable.
    expect(screen.getByTestId("participante-PATIO-3")).toHaveAttribute(
      "data-estado",
      "surdo transmitindo",
    );
  });
});
