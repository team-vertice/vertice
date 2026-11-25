import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";
import { i18n } from "@/i18n";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { useGroups } from "@/stores/groups";
import type { RoomSummary } from "@/types/signaling-internal";
import { BarraLateral } from "./Sidebar";

vi.mock("@/lib/runtime", () => ({
  entrarNaSala: vi.fn(),
  alterarStatus: vi.fn(),
  moverMembro: vi.fn(),
}));
vi.mock("@/lib/chat/client", () => ({ openTextRoom: vi.fn(), peekChat: vi.fn() }));
vi.mock("@/features/call/PingMeter", () => ({ MedidorDePing: () => null }));
const runtime = await import("@/lib/runtime");
const client = await import("@/lib/chat/client");

const person = (id: string, name: string, extra = {}) => ({
  id,
  name,
  account: false,
  muted: false,
  screenSharing: false,
  deafened: false,
  ...extra,
});
const rooms: RoomSummary[] = [
  {
    code: "PATIO",
    name: "Pátio",
    description: "",
    icon: "⌁",
    count: 3,
    gerenciar: true,
    participantes: [
      person("1", "ana"),
      person("2", "bia", { muted: true }),
      person("3", "caio", { deafened: true, muted: true, screenSharing: true, camera: true }),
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
  aoInicio?: () => void,
) =>
  render(
    <BarraLateral
      aoAbrirConta={() => {}}
      aoCriarSala={() => {}}
      aoGerenciarSala={aoGerenciarSala}
      aoGerenciarGrupo={aoGerenciarGrupo}
      aoInicio={aoInicio}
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
  JSON.parse(localStorage.getItem(STORAGE.gruposDasSalas) ?? "{}") as {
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

describe("list of rooms with participants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useGroups.setState({ layout: LAYOUT, podeEditar: true, recebido: true });
    useCall.setState({ modo: "servidor", salas: rooms, sala: null, nome: "ana", meuId: "1", perfil: null });
    useChat.setState({ deFora: false, sala: null });
  });

  it("opens the shop on a server and your themes in local mode", () => {
    const abrir = vi.fn();
    const { rerender } = render(
      <BarraLateral
        aoAbrirConta={() => {}}
        onOpenThemes={abrir}
        aoCriarSala={() => {}}
        aoGerenciarSala={() => {}}
        aoGerenciarGrupo={() => {}}
      />,
    );
    expect(screen.getByTestId("open-themes")).toHaveTextContent(/lojinha|shop|tienda/i);
    fireEvent.click(screen.getByTestId("open-themes"));
    expect(abrir).toHaveBeenCalledOnce();

    useCall.setState({ modo: "local" });
    rerender(
      <BarraLateral
        aoAbrirConta={() => {}}
        onOpenThemes={abrir}
        aoCriarSala={() => {}}
        aoGerenciarSala={() => {}}
        aoGerenciarGrupo={() => {}}
      />,
    );
    expect(screen.getByTestId("open-themes")).toHaveTextContent(/seus temas|your themes|tus temas/i);
  });

  it("clicking the brand returns to the start", () => {
    const inicio = vi.fn();
    montar(() => {}, () => {}, inicio);
    fireEvent.click(screen.getByTestId("ir-para-inicio"));
    expect(inicio).toHaveBeenCalled();
  });

  it("changes the status and keeps it in the browser", () => {
    vi.mocked(runtime.alterarStatus).mockImplementation((status) =>
      useCall.getState().definirStatus(status),
    );
    montar();
    const picker = screen.getByTestId("status-picker");
    expect(picker).toHaveAttribute("data-status", "disponivel");

    fireEvent.click(picker);
    fireEvent.click(screen.getByTestId("status-ocupado"));

    expect(runtime.alterarStatus).toHaveBeenCalledWith("ocupado");
    expect(screen.getByTestId("status-picker")).toHaveAttribute(
      "data-status",
      "ocupado",
    );
    expect(localStorage.getItem(STORAGE.status)).toBe("ocupado");
  });

  it("shows the account image in the footer when there is one", () => {
    useCall.setState({
      perfil: {
        id: "1",
        usuario: "ana",
        exibicao: "Ana",
        email: null,
        dono: false,
        convidado: false,
        cargos: [],
        permissoes: [],
        avatar: "/avatar/test.png",
        avatarMime: "image/png",
      },
    });
    montar();
    const image = document.querySelector(
      ".profile-row .avatar img",
    ) as HTMLImageElement | null;
    expect(image).not.toBeNull();
    expect(image?.getAttribute("src")).toContain("/avatar/test.png");
  });

  it("each room lists who is in it, with the status of each one", () => {
    montar();
    const list = screen.getByTestId("participantes-PATIO");
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("ana"),
      expect.stringContaining("bia"),
      expect.stringContaining("caio"),
    ]);
    expect(within(list).getByText("(você)")).toBeInTheDocument();
    expect(screen.getByTestId("participante-PATIO-2")).toHaveAttribute("data-estado", "mudo");
    expect(screen.getByTestId("participante-PATIO-3")).toHaveAttribute("data-estado", "surdo transmitindo camera");
    const caio = screen.getByTestId("participante-PATIO-3");
    expect(caio.querySelectorAll(".room-member-state svg")).toHaveLength(3);
    expect(screen.getByTestId("participante-PATIO-1")).toHaveAttribute("data-estado", "");
    expect(screen.queryByTestId("participantes-ESTUDIO")).toBeNull();
  });

  it("text room is channel: no participants and no icon to read from outside", () => {
    montar();
    expect(screen.queryByTestId("participantes-MURAL")).toBeNull();
    expect(screen.queryByTestId("chat-da-sala-MURAL")).toBeNull();
  });

  it("draws groups with the same kind of row, mixing voice and text", () => {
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

  it("room that is not in the layout appears in No group", () => {
    useCall.setState({
      salas: [
        ...rooms,
        { code: "NOVA", name: "Nova", description: "", icon: "✦", count: 0 },
      ],
    });
    montar();
    const semGrupo = document.querySelector('[data-grupo="sem-grupo"]') as HTMLElement;
    expect(semGrupo).not.toBeNull();
    expect(within(semGrupo).getByTestId("sala-NOVA")).toBeInTheDocument();
    expect(screen.getByText("Sem grupo")).toBeInTheDocument();
  });

  it("dragging a participant to another voice room sends the move", () => {
    useCall.setState({
      perfil: {
        id: "1",
        usuario: "ana",
        exibicao: "ana",
        dono: false,
        convidado: false,
        cargos: [],
        permissoes: ["mover_membros"],
      } as never,
    });
    montar();
    const pessoa = screen.getByTestId("participante-PATIO-2");
    const destino = document.querySelector('[data-codigo="ESTUDIO"]') as HTMLElement;
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => destino,
    });

    fireEvent.pointerDown(pessoa, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 120, clientY: 120 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 120, clientY: 120 });

    expect(runtime.moverMembro).toHaveBeenCalledWith("2", "ESTUDIO");
  });

  it("anyone can drag themselves to another voice room", () => {
    montar();
    const eu = screen.getByTestId("participante-PATIO-1");
    const destino = document.querySelector('[data-codigo="ESTUDIO"]') as HTMLElement;
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => destino,
    });
    fireEvent.pointerDown(eu, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 120, clientY: 120 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 120, clientY: 120 });
    expect(runtime.moverMembro).toHaveBeenCalledWith("1", "ESTUDIO");
  });

  it("dragging the handle puts the room in the other's place, within the group", () => {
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
    expect(client.peekChat).not.toHaveBeenCalled();
  });

  it("dragging to another group mixes voice and text", () => {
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

  it("the arrows on the handle move up and down the room; Ctrl changes group", () => {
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

  it("server without groups: whoever organizes sends the layout that is on the screen", () => {
    useGroups.setState({ layout: null, podeEditar: true, recebido: true });
    montar();
    // Default groups exist on the screen and go to the server — they are where the
    // rooms will be able to inherit permissions.
    expect(leituraDeLayout().grupos.map((group) => group.id)).toHaveLength(2);
    expect(leituraDeLayout().grupos[0]?.salas.length).toBeGreaterThan(0);
  });

  it("guest does not send any layout to the server", () => {
    useGroups.setState({ layout: null, podeEditar: false, recebido: true });
    montar();
    expect(localStorage.getItem(STORAGE.gruposDasSalas)).toBeNull();
  });

  it("group gear opens group permissions", () => {
    const aoGerenciarGrupo = vi.fn();
    montar(() => {}, aoGerenciarGrupo);
    fireEvent.click(screen.getByTestId("permissoes-do-grupo-g-voz"));
    expect(aoGerenciarGrupo).toHaveBeenCalledWith({ id: "g-voz", nome: "Salas de voz" });
  });

  it("the arrows in the group handle move up and down the entire category", () => {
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

  it("dragging the group handle changes the order of the groups, without touching the rooms", () => {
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

  it("the room whose chat is open stays highlighted, even when empty", () => {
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

  it("the call room and the room being read are both highlighted", () => {
    useCall.setState({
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

  it("collapsing the group hides the rooms without deleting anything", () => {
    montar();
    const voice = document.querySelector('[data-grupo="g-voz"]') as HTMLElement;
    fireEvent.click(within(voice).getByRole("button", { name: "Recolher Salas de voz" }));
    expect(screen.queryByTestId("sala-PATIO")).toBeNull();
    fireEvent.click(within(voice).getByRole("button", { name: "Abrir Salas de voz" }));
    expect(screen.getByTestId("sala-PATIO")).toBeInTheDocument();
  });

  it("whoever is not an Owner or Administrator only watches: without handle and without group controls", () => {
    useGroups.setState({ layout: LAYOUT, podeEditar: false, recebido: true });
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

  it("empty group shows a target for dragging", () => {
    useGroups.setState({
      layout: { grupos: [...LAYOUT.grupos, { id: "g-vazio", nome: "Vazio", salas: [] }], soltas: [] },
      podeEditar: true,
      recebido: true,
    });
    montar();
    expect(screen.getByTestId("grupo-vazio-g-vazio")).toHaveTextContent(
      "Arraste uma sala para cá",
    );
  });

  it("in local mode, guest does not organize and account created in the app does", () => {
    // Before the server response, the right comes from the profile.
    useGroups.setState({ layout: LAYOUT, podeEditar: false, recebido: false });
    useCall.setState({ modo: "local", conta: false });
    montar();
    expect(screen.queryByTestId("alca-PATIO")).toBeNull();
    expect(screen.queryByTestId("novo-grupo")).toBeNull();
  });

  it("in local mode, the account created in the app can organize", () => {
    useGroups.setState({ layout: LAYOUT, podeEditar: false, recebido: false });
    useCall.setState({ modo: "local", conta: true });
    montar();
    expect(screen.getByTestId("alca-PATIO")).toBeInTheDocument();
    expect(screen.getByTestId("novo-grupo")).toBeInTheDocument();
  });

  it("clicking on the text room opens the channel, without entering the call", () => {
    montar();
    fireEvent.click(screen.getByTestId("sala-MURAL"));
    expect(client.openTextRoom).toHaveBeenCalledWith("MURAL");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("room with password: just the count, without list and without chat icon", () => {
    montar();
    expect(screen.getByTestId("sala-COFRE")).toHaveTextContent("2");
    expect(screen.queryByTestId("participantes-COFRE")).toBeNull();
    expect(screen.queryByTestId("chat-da-sala-COFRE")).toBeNull();
  });

  it("the icon opens the room chat without entering it", () => {
    montar();
    fireEvent.click(screen.getByTestId("chat-da-sala-ESTUDIO"));
    expect(client.peekChat).toHaveBeenCalledWith("ESTUDIO");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("permissions gear only appears in manageable room", () => {
    const aoGerenciarSala = vi.fn();
    montar(aoGerenciarSala);
    expect(screen.queryByTestId("permissoes-da-sala-ESTUDIO")).toBeNull();
    fireEvent.click(screen.getByTestId("permissoes-da-sala-PATIO"));
    expect(aoGerenciarSala).toHaveBeenCalledWith("PATIO");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("clicking on the room keeps entering", () => {
    montar();
    fireEvent.click(screen.getByTestId("sala-PATIO"));
    expect(runtime.entrarNaSala).toHaveBeenCalledWith("PATIO");
    expect(client.peekChat).not.toHaveBeenCalled();
  });

  it("the collapse button is on the room row, not inside the list", () => {
    montar();
    const linha = screen.getByTestId("recolher-participantes-PATIO").closest(".room-row");
    expect(linha).not.toBeNull();
    expect(linha).toContainElement(screen.getByTestId("sala-PATIO"));
    expect(screen.getByTestId("participantes-PATIO").closest(".room-row")).toBeNull();
  });

  it("collapsing the list of participants only hides it, and the room remains clickable", () => {
    montar();
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    expect(screen.queryByTestId("participantes-PATIO")).toBeNull();
    expect(screen.getByTestId("recolher-participantes-PATIO")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByTestId("sala-PATIO"));
    expect(runtime.entrarNaSala).toHaveBeenCalledWith("PATIO");
  });

  it("expanding again shows the list, and the status is saved in the browser", () => {
    montar();
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    expect(screen.getByTestId("participantes-PATIO")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    expect(JSON.parse(localStorage.getItem("vertice-participantes-recolhidos") ?? "[]")).toEqual(["PATIO"]);
  });

  it("the choice survives remounting the bar (reload the page)", () => {
    localStorage.setItem("vertice-participantes-recolhidos", JSON.stringify(["PATIO"]));
    montar();
    expect(screen.queryByTestId("participantes-PATIO")).toBeNull();
  });

  it("change interface texts without changing the data-state contract", async () => {
    await i18n.changeLanguage("en");
    montar();

    expect(screen.getByText("Your rooms")).toBeInTheDocument();
    expect(screen.getByLabelText("Main navigation")).toBeInTheDocument();
    expect(within(screen.getByTestId("participantes-PATIO")).getByText("(you)")).toBeInTheDocument();
    // The CSS reads this attribute; it is not interface text and is stable.
    expect(screen.getByTestId("participante-PATIO-3")).toHaveAttribute(
      "data-estado",
      "surdo transmitindo camera",
    );
  });

  it("offers the local VPN next to settings in desktop local mode", () => {
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
    };
    useCall.setState({ modo: "local" });
    const abrir = vi.fn();
    render(
      <BarraLateral
        aoAbrirConta={() => {}}
        aoAbrirVpn={abrir}
        aoCriarSala={() => {}}
        aoGerenciarSala={() => {}}
        aoGerenciarGrupo={() => {}}
      />,
    );
    fireEvent.click(screen.getByTestId("abrir-vpn"));
    expect(abrir).toHaveBeenCalledOnce();
    delete (window as unknown as { vertice?: unknown }).vertice;
  });

  it("mobile: opens as a drawer and has its own close button", () => {
    const fechar = vi.fn();
    render(
      <BarraLateral
        aoAbrirConta={() => {}}
        aoCriarSala={() => {}}
        aoGerenciarSala={() => {}}
        aoGerenciarGrupo={() => {}}
        abertaNoCelular
        aoFecharMenu={fechar}
      />,
    );
    expect(document.querySelector(".sidebar")).toHaveClass("is-mobile-open");
    fireEvent.click(screen.getByTestId("fechar-menu"));
    expect(fechar).toHaveBeenCalledOnce();
  });
});
