import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";
import { i18n } from "@/i18n";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { useGroups } from "@/stores/groups";
import type { RoomSummary } from "@/types/signaling";
import { Sidebar } from "./Sidebar";
import { version } from "../../../../package.json";

vi.mock("@/lib/runtime", () => ({
  joinRoom: vi.fn(),
  changeStatus: vi.fn(),
  moveMember: vi.fn(),
}));
vi.mock("@/lib/chat/client", () => ({ openTextRoom: vi.fn(), peekChat: vi.fn() }));
vi.mock("@/features/call/PingMeter", () => ({ PingMeter: () => null }));
const runtime = await import("@/lib/runtime");
const client = await import("@/lib/chat/client");

const person = (id: string, name: string, extra = {}) => ({
  id,
  userName: name,
  account: false,
  muted: false,
  screenSharing: false,
  deafened: false,
  ...extra,
});
const rooms: RoomSummary[] = [
  {
    code: "PATIO",
    roomName: "Pátio",
    description: "",
    icon: "⌁",
    count: 3,
    manage: true,
    participants: [
      person("1", "ana"),
      person("2", "bia", { muted: true }),
      person("3", "caio", { deafened: true, muted: true, screenSharing: true, camera: true }),
    ],
  },
  { code: "ESTUDIO", roomName: "Estúdio", description: "", icon: "◐", count: 0, participants: [] },
  { code: "COFRE", roomName: "Cofre", description: "", icon: "🔒", count: 2, protected: true, participants: [] },
  {
    code: "MURAL",
    roomName: "Mural",
    description: "",
    icon: "✎",
    kind: "text",
    count: 0,
    participants: [],
  },
];

const mount = (
  onManageRoom: (code: string) => void = () => {},
  onManageGroup: (group: { id: string; name: string }) => void = () => {},
  onHome?: () => void,
) =>
  render(
    <Sidebar
      onOpenAccount={() => {}}
      onCreateRoom={() => {}}
      onManageRoom={onManageRoom}
      onManageGroup={onManageGroup}
      onHome={onHome}
    />,
  );

/**
 * Layout with fixed ids: everyday groups, with voice and text already separated.
 */
const LAYOUT = {
  groups: [
    { id: "g-voz", groupName: "Salas de voz", rooms: ["PATIO", "ESTUDIO", "COFRE"] },
    { id: "g-texto", groupName: "Canais de texto", rooms: ["MURAL"] },
  ],
  loose: [] as string[],
};

/**
 * Layout that went to the server (here, to the local cache).
 */
const readLayout = () => {
  const raw = JSON.parse(localStorage.getItem(STORAGE.roomGroups) ?? "{}");
  return {
    groups: (raw.grupos ?? raw.groups ?? []).map((group: any) => ({
      id: group.id,
      groupName: group.nome ?? group.groupName,
      rooms: group.salas ?? group.rooms ?? [],
    })),
    loose: raw.soltas ?? raw.loose ?? [],
  } as {
    groups: { id: string; groupName: string; rooms: string[] }[];
    loose: string[];
  };
};

const groupRooms = (index: number) => readLayout().groups[index]?.rooms ?? [];

/**
 * Center of simulated range of a room (or any target with date code).
 */
const center = (code: string) => {
  const box = document!.querySelector(`[data-code="${code}"]`)!.getBoundingClientRect();
  return box.top + (box.bottom - box.top) / 2;
};

/**
 * jsdom doesn't measure anything: each line becomes a 40 px strip, in the order of DOM.
 */
const simulateHeights = () => {
  const rows = [
    ...document.querySelectorAll<HTMLElement>(
      ".room-item, .room-group-title, .room-group-empty",
    ),
  ];
  rows.forEach((row, index) => {
    row.getBoundingClientRect = () =>
      ({
        top: index * 40,
        bottom: index * 40 + 38,
        height: 38,
        left: 0,
        right: 200,
        width: 200,
        x: 0,
        y: index * 40,
        toJSON: () => ({}),
      }) as DOMRect;
  });
};

/**
 * jsdom doesn't measure anything: each group becomes a block of 200 px, in the order of DOM.
 */
const simulateGroups = () => {
  const groups = [...document.querySelectorAll<HTMLElement>(".room-group[data-group]")];
  groups.forEach((group, index) => {
    group.getBoundingClientRect = () =>
      ({
        top: index * 200,
        bottom: index * 200 + 200,
        height: 200,
        left: 0,
        right: 200,
        width: 200,
        x: 0,
        y: index * 200,
        toJSON: () => ({}),
      }) as DOMRect;
  });
};

describe("list of rooms with participants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useGroups.setState({ layout: LAYOUT, canEdit: true, received: true });
    useCall.setState({ mode: "server", rooms: rooms, room: null, name: "ana", myId: "1", profile: null });
    useChat.setState({ outside: false, room: null });
  });

  it("opens the shop on a server and your themes in local mode", () => {
    const open = vi.fn();
    const { rerender } = render(
      <Sidebar
        onOpenAccount={() => {}}
        onOpenThemes={open}
        onCreateRoom={() => {}}
        onManageRoom={() => {}}
        onManageGroup={() => {}}
      />,
    );
    expect(screen.getByTestId("open-themes")).toHaveTextContent(/lojinha|shop|tienda/i);
    fireEvent.click(screen.getByTestId("open-themes"));
    expect(open).toHaveBeenCalledOnce();

    useCall.setState({ mode: "local" });
    rerender(
      <Sidebar
        onOpenAccount={() => {}}
        onOpenThemes={open}
        onCreateRoom={() => {}}
        onManageRoom={() => {}}
        onManageGroup={() => {}}
      />,
    );
    expect(screen.getByTestId("open-themes")).toHaveTextContent(/seus temas|your themes|tus temas/i);
  });

  it("clicking the brand returns to the start", () => {
    const inicio = vi.fn();
    mount(() => {}, () => {}, inicio);
    fireEvent.click(screen.getByTestId("go-home"));
    expect(inicio).toHaveBeenCalled();
  });

  it("changes the status and keeps it in the browser", () => {
    vi.mocked(runtime.changeStatus).mockImplementation((status) =>
      useCall.getState().setStatus(status),
    );
    mount();
    const picker = screen.getByTestId("status-picker");
    expect(picker).toHaveAttribute("data-status", "online");

    fireEvent.click(picker);
    fireEvent.click(screen.getByTestId("status-busy"));

    expect(runtime.changeStatus).toHaveBeenCalledWith("busy");
    expect(screen.getByTestId("status-picker")).toHaveAttribute(
      "data-status",
      "busy",
    );
    expect(localStorage.getItem(STORAGE.status)).toBe("busy");
  });

  it("shows the account image in the footer when there is one", () => {
    useCall.setState({
      profile: {
        id: "1",
        userName: "ana",
        displayName: "Ana",
        email: null,
        owner: false,
        guest: false,
        roles: [],
        permissions: [],
        avatar: "/avatar/test.png",
        avatarMime: "image/png",
      },
    });
    mount();
    const image = document.querySelector(
      ".profile-row .avatar img",
    ) as HTMLImageElement | null;
    expect(image).not.toBeNull();
    expect(image?.getAttribute("src")).toContain("/avatar/test.png");
  });

  it("each room lists who is in it, with the status of each one", () => {
    mount();
    const list = screen.getByTestId("participants-PATIO");
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("ana"),
      expect.stringContaining("bia"),
      expect.stringContaining("caio"),
    ]);
    expect(within(list).getByText("(você)")).toBeInTheDocument();
    expect(screen.getByTestId("participant-PATIO-2")).toHaveAttribute("data-state", "muted");
    expect(screen.getByTestId("participant-PATIO-3")).toHaveAttribute("data-state", "deafened sharing camera");
    const caio = screen.getByTestId("participant-PATIO-3");
    expect(caio.querySelectorAll(".room-member-state svg")).toHaveLength(3);
    expect(screen.getByTestId("participant-PATIO-1")).toHaveAttribute("data-state", "");
    expect(screen.queryByTestId("participants-ESTUDIO")).toBeNull();
  });

  it("text room is channel: no participants and no icon to read from outside", () => {
    mount();
    expect(screen.queryByTestId("participants-MURAL")).toBeNull();
    expect(screen.queryByTestId("room-chat-MURAL")).toBeNull();
  });

  it("draws groups with the same kind of row, mixing voice and text", () => {
    mount();
    expect(screen.getByText("Salas de voz")).toBeInTheDocument();
    expect(screen.getByText("Canais de texto")).toBeInTheDocument();

    const voice = document.querySelector('[data-group="g-voz"]') as HTMLElement;
    const text = document.querySelector('[data-group="g-texto"]') as HTMLElement;
    expect(within(voice).getByTestId("room-PATIO")).toBeInTheDocument();
    expect(within(voice).queryByTestId("room-MURAL")).toBeNull();
    expect(within(text).getByTestId("room-MURAL")).toBeInTheDocument();

    // Text channel: "#" dashed and uncounted; voice room: icon and pill.
    const channel = screen.getByTestId("room-MURAL");
    expect(channel.querySelector(".room-glyph")).toHaveTextContent("#");
    expect(channel.querySelector(".room-glyph")).toHaveClass("is-text");
    expect(channel.querySelector(".room-count")).toBeNull();

    expect(screen.getByTestId("room-PATIO").querySelector(".room-glyph")).toHaveTextContent("⌁");
    expect(screen.getByTestId("room-PATIO").querySelector(".room-count")).toHaveClass("is-full");
    expect(screen.getByTestId("room-ESTUDIO").querySelector(".room-count")).not.toHaveClass(
      "is-full",
    );
  });

  it("room that is not in the layout appears in No group", () => {
    useCall.setState({
      rooms: [
        ...rooms,
        { code: "NOVA", roomName: "Nova", description: "", icon: "✦", count: 0 },
      ],
    });
    mount();
    const noGroup = document.querySelector('[data-group="sem-grupo"]') as HTMLElement;
    expect(noGroup).not.toBeNull();
    expect(within(noGroup).getByTestId("room-NOVA")).toBeInTheDocument();
    expect(screen.getByText("Sem grupo")).toBeInTheDocument();
  });

  it("dragging a participant to another voice room sends the move", () => {
    useCall.setState({
      profile: {
        id: "1",
        userName: "ana",
        displayName: "ana",
        owner: false,
        guest: false,
        roles: [],
        permissions: ["mover_membros"],
      } as never,
    });
    mount();
    const person = screen.getByTestId("participant-PATIO-2");
    const destino = document.querySelector('[data-code="ESTUDIO"]') as HTMLElement;
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => destino,
    });

    fireEvent.pointerDown(person, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 120, clientY: 120 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 120, clientY: 120 });

    expect(runtime.moveMember).toHaveBeenCalledWith("2", "ESTUDIO");
  });

  it("anyone can drag themselves to another voice room", () => {
    mount();
    const eu = screen.getByTestId("participant-PATIO-1");
    const destino = document.querySelector('[data-code="ESTUDIO"]') as HTMLElement;
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => destino,
    });
    fireEvent.pointerDown(eu, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 120, clientY: 120 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 120, clientY: 120 });
    expect(runtime.moveMember).toHaveBeenCalledWith("1", "ESTUDIO");
  });

  it("dragging the handle puts the room in the other's place, within the group", () => {
    mount();
    simulateHeights();
    const handle = screen.getByTestId("handle-ESTUDIO");
    const patio = document.querySelector('[data-code="PATIO"]')!.getBoundingClientRect();
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: center("ESTUDIO") });
    fireEvent.pointerMove(document.body, { pointerId: 1, clientY: patio.top + 4 });
    fireEvent.pointerUp(document.body, { pointerId: 1, clientY: patio.top + 4 });

    expect(groupRooms(0)).toEqual(["ESTUDIO", "PATIO", "COFRE"]);
    expect(
      [...document.querySelectorAll(".room-item")].map((i) => i.getAttribute("data-code")).slice(0, 2),
    ).toEqual(["ESTUDIO", "PATIO"]);
    // Dragging does not enter the room or open the chat.
    expect(runtime.joinRoom).not.toHaveBeenCalled();
    expect(client.peekChat).not.toHaveBeenCalled();
  });

  it("dragging to another group mixes voice and text", () => {
    mount();
    simulateHeights();
    const handle = screen.getByTestId("handle-MURAL");
    const patio = document.querySelector('[data-code="PATIO"]')!.getBoundingClientRect();
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: center("MURAL") });
    fireEvent.pointerMove(document.body, { pointerId: 1, clientY: patio.top + 4 });
    fireEvent.pointerUp(document.body, { pointerId: 1, clientY: patio.top + 4 });

    const layout = readLayout();
    expect(layout.groups[0]?.rooms).toEqual(["MURAL", "PATIO", "ESTUDIO", "COFRE"]);
    expect(layout.groups[1]?.rooms).toEqual([]);
    const voice = document.querySelector('[data-group="g-voz"]') as HTMLElement;
    expect(within(voice).getByTestId("room-MURAL")).toBeInTheDocument();
  });

  it("the arrows on the handle move up and down the room; Ctrl changes group", () => {
    mount();
    const handle = screen.getByTestId("handle-ESTUDIO");
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(groupRooms(0)).toEqual(["ESTUDIO", "PATIO", "COFRE"]);

    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(groupRooms(0)).toEqual(["PATIO", "ESTUDIO", "COFRE"]);

    // Ctrl+↓ takes you to the next group at the end.
    fireEvent.keyDown(handle, { key: "ArrowDown", ctrlKey: true });
    expect(groupRooms(1)).toEqual(["MURAL", "ESTUDIO"]);
  });

  it("server without groups: whoever organizes sends the layout that is on the screen", () => {
    useGroups.setState({ layout: null, canEdit: true, received: true });
    mount();
    // Default groups exist on the screen and go to the server — they are where the
    // rooms will be able to inherit permissions.
    expect(readLayout().groups.map((group) => group.id)).toHaveLength(2);
    expect(readLayout().groups[0]?.rooms.length).toBeGreaterThan(0);
  });

  it("guest does not send any layout to the server", () => {
    useGroups.setState({ layout: null, canEdit: false, received: true });
    mount();
    expect(localStorage.getItem(STORAGE.roomGroups)).toBeNull();
  });

  it("group gear opens group permissions", () => {
    const onManageGroup = vi.fn();
    mount(() => {}, onManageGroup);
    fireEvent.click(screen.getByTestId("group-permissions-g-voz"));
    expect(onManageGroup).toHaveBeenCalledWith({ id: "g-voz", name: "Salas de voz" });
  });

  it("the arrows in the group handle move up and down the entire category", () => {
    mount();
    const handle = screen.getByTestId("move-group-g-texto");
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(readLayout().groups.map((group) => group.id)).toEqual([
      "g-texto",
      "g-voz",
    ]);
    // The rooms go together: nothing changes within each group.
    expect(groupRooms(0)).toEqual(["MURAL"]);
    expect(groupRooms(1)).toEqual(["PATIO", "ESTUDIO", "COFRE"]);

    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(readLayout().groups.map((group) => group.id)).toEqual([
      "g-voz",
      "g-texto",
    ]);
  });

  it("dragging the group handle changes the order of the groups, without touching the rooms", () => {
    mount();
    simulateGroups();
    const handle = screen.getByTestId("move-group-g-texto");
    fireEvent.pointerDown(handle, { button: 0, clientY: 300 });
    // Pointer in the middle of the first group: the second enters before it.
    fireEvent.pointerMove(window, { clientY: 20 });
    fireEvent.pointerUp(window);
    expect(readLayout().groups.map((group) => group.id)).toEqual([
      "g-texto",
      "g-voz",
    ]);
    expect(groupRooms(0)).toEqual(["MURAL"]);
    expect(groupRooms(1)).toEqual(["PATIO", "ESTUDIO", "COFRE"]);
  });

  it("the room whose chat is open stays highlighted, even when empty", () => {
    useChat.setState({ outside: true, room: "ESTUDIO" });
    mount();
    expect(screen.getByTestId("room-ESTUDIO").closest(".room-row")).toHaveClass("active");
    expect(screen.getByTestId("room-chat-ESTUDIO")).toHaveClass("is-reading");
    expect(screen.getByTestId("room-chat-ESTUDIO")).toHaveAttribute(
      "title",
      "Chat de Estúdio aberto na lateral",
    );
    expect(screen.getByTestId("room-PATIO").closest(".room-row")).not.toHaveClass("active");
  });

  it("the call room and the room being read are both highlighted", () => {
    useCall.setState({
      room: { code: "PATIO", roomName: "Pátio", description: "", icon: "⌁", kind: "voice" },
    });
    useChat.setState({ outside: true, room: "ESTUDIO" });
    mount();
    expect(screen.getByTestId("room-PATIO").closest(".room-row")).toHaveClass("active");
    expect(screen.getByTestId("room-ESTUDIO").closest(".room-row")).toHaveClass("active");
    expect(screen.getByTestId("room-chat-PATIO")).not.toHaveClass("is-reading");
  });

  it("creates, renames and removes groups", () => {
    mount();
    fireEvent.click(screen.getByTestId("new-group"));
    const field = screen.getByLabelText("Nome do grupo") as HTMLInputElement;
    expect(field.value).toBe("Novo grupo");
    fireEvent.change(field, { target: { value: "Música" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(screen.getByText("Música")).toBeInTheDocument();
    expect(readLayout().groups.map((group) => group.groupName)).toEqual([
      "Salas de voz",
      "Canais de texto",
      "Música",
    ]);

    const voice = screen.getByText("Salas de voz").closest(".room-group") as HTMLElement;
    fireEvent.click(within(voice).getByLabelText("Renomear Salas de voz"));
    const renameInput = screen.getByLabelText("Nome do grupo") as HTMLInputElement;
    fireEvent.change(renameInput, { target: { value: "Conversas" } });
    fireEvent.keyDown(renameInput, { key: "Enter" });
    expect(screen.getByText("Conversas")).toBeInTheDocument();

    const text = screen.getByText("Canais de texto").closest(".room-group") as HTMLElement;
    fireEvent.click(within(text).getByLabelText("Remover Canais de texto"));
    expect(screen.queryByText("Canais de texto")).toBeNull();
    // Without the group, the room does not disappear: it goes to "No group".
    const noGroup = document.querySelector('[data-group="sem-grupo"]') as HTMLElement;
    expect(within(noGroup).getByTestId("room-MURAL")).toBeInTheDocument();
  });

  it("collapsing the group hides the rooms without deleting anything", () => {
    mount();
    const voice = document.querySelector('[data-group="g-voz"]') as HTMLElement;
    fireEvent.click(within(voice).getByRole("button", { name: "Recolher Salas de voz" }));
    expect(screen.queryByTestId("room-PATIO")).toBeNull();
    fireEvent.click(within(voice).getByRole("button", { name: "Abrir Salas de voz" }));
    expect(screen.getByTestId("room-PATIO")).toBeInTheDocument();
  });

  it("whoever is not an Owner or Administrator only watches: without handle and without group controls", () => {
    useGroups.setState({ layout: LAYOUT, canEdit: false, received: true });
    mount();
    expect(screen.queryByTestId("handle-PATIO")).toBeNull();
    expect(screen.queryByTestId("new-group")).toBeNull();
    expect(screen.queryByLabelText("Renomear Salas de voz")).toBeNull();
    expect(screen.queryByLabelText("Remover Canais de texto")).toBeNull();
    expect(screen.queryByTestId("group-permissions-g-voz")).toBeNull();
    expect(screen.queryByTestId("move-group-g-voz")).toBeNull();
    // The list is still there, and collecting the group is up to those who look.
    expect(screen.getByTestId("room-PATIO")).toBeInTheDocument();
    const voice = document.querySelector('[data-group="g-voz"]') as HTMLElement;
    fireEvent.click(within(voice).getByRole("button", { name: "Recolher Salas de voz" }));
    expect(screen.queryByTestId("room-PATIO")).toBeNull();
  });

  it("empty group shows a target for dragging", () => {
    useGroups.setState({
      layout: { groups: [...LAYOUT.groups, { id: "g-vazio", groupName: "Vazio", rooms: [] }], loose: [] },
      canEdit: true,
      received: true,
    });
    mount();
    expect(screen.getByTestId("empty-group-g-vazio")).toHaveTextContent(
      "Arraste uma sala para cá",
    );
  });

  it("in local mode, guest does not organize and account created in the app does", () => {
    // Before the server response, the right comes from the profile.
    useGroups.setState({ layout: LAYOUT, canEdit: false, received: false });
    useCall.setState({ mode: "local", account: false });
    mount();
    expect(screen.queryByTestId("handle-PATIO")).toBeNull();
    expect(screen.queryByTestId("new-group")).toBeNull();
  });

  it("in local mode, the account created in the app can organize", () => {
    useGroups.setState({ layout: LAYOUT, canEdit: false, received: false });
    useCall.setState({ mode: "local", account: true });
    mount();
    expect(screen.getByTestId("handle-PATIO")).toBeInTheDocument();
    expect(screen.getByTestId("new-group")).toBeInTheDocument();
  });

  it("clicking on the text room opens the channel, without entering the call", () => {
    mount();
    fireEvent.click(screen.getByTestId("room-MURAL"));
    expect(client.openTextRoom).toHaveBeenCalledWith("MURAL");
    expect(runtime.joinRoom).not.toHaveBeenCalled();
  });

  it("room with password: just the count, without list and without chat icon", () => {
    mount();
    expect(screen.getByTestId("room-COFRE")).toHaveTextContent("2");
    expect(screen.queryByTestId("participants-COFRE")).toBeNull();
    expect(screen.queryByTestId("room-chat-COFRE")).toBeNull();
  });

  it("the icon opens the room chat without entering it", () => {
    mount();
    fireEvent.click(screen.getByTestId("room-chat-ESTUDIO"));
    expect(client.peekChat).toHaveBeenCalledWith("ESTUDIO");
    expect(runtime.joinRoom).not.toHaveBeenCalled();
  });

  it("permissions gear only appears in manageable room", () => {
    const onManageRoom = vi.fn();
    mount(onManageRoom);
    expect(screen.queryByTestId("room-permissions-ESTUDIO")).toBeNull();
    fireEvent.click(screen.getByTestId("room-permissions-PATIO"));
    expect(onManageRoom).toHaveBeenCalledWith("PATIO");
    expect(runtime.joinRoom).not.toHaveBeenCalled();
  });

  it("clicking on the room keeps entering", () => {
    mount();
    fireEvent.click(screen.getByTestId("room-PATIO"));
    expect(runtime.joinRoom).toHaveBeenCalledWith("PATIO");
    expect(client.peekChat).not.toHaveBeenCalled();
  });

  it("the collapse button is on the room row, not inside the list", () => {
    mount();
    const row = screen.getByTestId("collapse-participants-PATIO").closest(".room-row");
    expect(row).not.toBeNull();
    expect(row).toContainElement(screen.getByTestId("room-PATIO"));
    expect(screen.getByTestId("participants-PATIO").closest(".room-row")).toBeNull();
  });

  it("collapsing the list of participants only hides it, and the room remains clickable", () => {
    mount();
    fireEvent.click(screen.getByTestId("collapse-participants-PATIO"));
    expect(screen.queryByTestId("participants-PATIO")).toBeNull();
    expect(screen.getByTestId("collapse-participants-PATIO")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByTestId("room-PATIO"));
    expect(runtime.joinRoom).toHaveBeenCalledWith("PATIO");
  });

  it("expanding again shows the list, and the status is saved in the browser", () => {
    mount();
    fireEvent.click(screen.getByTestId("collapse-participants-PATIO"));
    fireEvent.click(screen.getByTestId("collapse-participants-PATIO"));
    expect(screen.getByTestId("participants-PATIO")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("collapse-participants-PATIO"));
    expect(JSON.parse(localStorage.getItem("vertice-participantes-recolhidos") ?? "[]")).toEqual(["PATIO"]);
  });

  it("the choice survives remounting the bar (reload the page)", () => {
    localStorage.setItem("vertice-participantes-recolhidos", JSON.stringify(["PATIO"]));
    mount();
    expect(screen.queryByTestId("participants-PATIO")).toBeNull();
  });

  it("change interface texts without changing the data-state contract", async () => {
    await i18n.changeLanguage("en");
    mount();

    expect(screen.getByText("Your rooms")).toBeInTheDocument();
    expect(screen.getByLabelText("Main navigation")).toBeInTheDocument();
    expect(within(screen.getByTestId("participants-PATIO")).getByText("(you)")).toBeInTheDocument();
    // The CSS reads this attribute; it is not interface text and is stable.
    expect(screen.getByTestId("participant-PATIO-3")).toHaveAttribute(
      "data-state",
      "deafened sharing camera",
    );
  });

  it("keeps the server bundle version in the brand even inside Electron", () => {
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: { appVersion: "9.9.9", platform: "linux" },
    };
    try {
      mount();
      expect(document.querySelector(".brand-version")?.textContent).toBe(
        `v${version}`,
      );
    } finally {
      delete (window as unknown as { vertice?: unknown }).vertice;
    }
  });

  it("offers the local VPN next to settings in desktop local mode", () => {
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
    };
    useCall.setState({ mode: "local" });
    const open = vi.fn();
    render(
      <Sidebar
        onOpenAccount={() => {}}
        onOpenVpn={open}
        onCreateRoom={() => {}}
        onManageRoom={() => {}}
        onManageGroup={() => {}}
      />,
    );
    fireEvent.click(screen.getByTestId("open-vpn"));
    expect(open).toHaveBeenCalledOnce();
    delete (window as unknown as { vertice?: unknown }).vertice;
  });

  it("mobile: opens as a drawer and has its own close button", () => {
    const close = vi.fn();
    render(
      <Sidebar
        onOpenAccount={() => {}}
        onCreateRoom={() => {}}
        onManageRoom={() => {}}
        onManageGroup={() => {}}
        mobileOpen
        onCloseMenu={close}
      />,
    );
    expect(document.querySelector(".sidebar")).toHaveClass("is-mobile-open");
    fireEvent.click(screen.getByTestId("close-menu"));
    expect(close).toHaveBeenCalledOnce();
  });
});
