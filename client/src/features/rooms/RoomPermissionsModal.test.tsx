import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRoomPermissions } from "@/stores/roomPermissions";
import type { Role } from "@/types/roles";
import { RoomPermissionsModal } from "./RoomPermissionsModal";

vi.mock("@/lib/rooms/client", () => ({
  openRoomPermissions: vi.fn(),
  openGroupPermissions: vi.fn(),
  closeRoomPermissions: vi.fn(),
  setRoomPermission: vi.fn(),
  setGroupPermission: vi.fn(),
  setRoomInheritance: vi.fn(),
  deleteRoom: vi.fn(),
}));
const rooms = await import("@/lib/rooms/client");

const membro: Role = {
  id: "membro",
  name: "Membro",
  color: "#c7f277",
  position: 10,
  permissions: [],
  system: true,
};

const VAZIO = {
  target: null,
  permanent: false,
  inheritsGroup: false,
  group: null,
  loading: false,
  saving: false,
  error: null,
  permissions: {},
  roles: [] as Role[],
  members: [],
};

const abrirStore = (extra = {}) =>
  useRoomPermissions.setState({
    ...VAZIO,
    target: { type: "room", id: "PATIO" },
    roles: [membro],
    members: [{ accountId: "c1", userName: "marina", owner: false }],
    ...extra,
  });

describe("room permissions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRoomPermissions.setState({ ...VAZIO });
  });

  it("asks for permissions when opening and lists @all, roles and accounts", () => {
    abrirStore();
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    expect(rooms.openRoomPermissions).toHaveBeenCalledWith("PATIO");
    expect(screen.getByTestId("target-@all")).toBeInTheDocument();
    expect(screen.getByTestId("target-cargo:membro")).toBeInTheDocument();
    expect(screen.getByTestId("target-conta:c1")).toBeInTheDocument();
  });

  it("deny access in @all goes to the server with the target and key", async () => {
    abrirStore();
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("room-permission-@all-acessar-negar"));
    expect(rooms.setRoomPermission).toHaveBeenCalledWith(
      "PATIO",
      "@all",
      "acessar",
      "negar",
    );
  });

  it("changing targets changes the controls for that role", async () => {
    abrirStore({ permissions: { "@all": { acessar: "negar" } } });
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    // The excepted target is marked.
    expect(screen.getByTestId("target-@all")).toHaveTextContent("•");
    await userEvent.click(screen.getByTestId("target-cargo:membro"));
    await userEvent.click(screen.getByTestId("room-permission-cargo:membro-conversar-permitir"));
    expect(rooms.setRoomPermission).toHaveBeenCalledWith(
      "PATIO",
      "cargo:membro",
      "conversar",
      "permitir",
    );
  });

  it("«inherit» sends null, which deletes the exception", async () => {
    abrirStore({ permissions: { "@all": { acessar: "negar" } } });
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("room-permission-@all-acessar-herdar"));
    expect(rooms.setRoomPermission).toHaveBeenCalledWith(
      "PATIO",
      "@all",
      "acessar",
      null,
    );
  });

  it("delete the room only after confirming", async () => {
    abrirStore();
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("room-delete-message"));
    expect(rooms.deleteRoom).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId("room-delete-message-confirm"));
    expect(rooms.deleteRoom).toHaveBeenCalledWith("PATIO");
  });

  it("room default warns that it cannot be deleted", () => {
    abrirStore({ permanent: true });
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    expect(screen.queryByTestId("room-delete-message")).toBeNull();
    expect(screen.getByTestId("permanent-room")).toBeInTheDocument();
  });

  it("shows the error that the server returned", () => {
    abrirStore({ error: "Você não pode gerenciar as permissões desta sala." });
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    expect(screen.getByTestId("room-permissions-error")).toHaveTextContent(
      /não pode gerenciar/i,
    );
  });

  it("turns group inheritance on and off (separate option, reversible)", async () => {
    abrirStore({ group: { id: "g-voz", name: "Salas de voz", permissions: {} } });
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    const interruptor = screen.getByTestId("room-inherit-group");
    expect(interruptor).toHaveAttribute("aria-checked", "false");
    await userEvent.click(interruptor);
    expect(rooms.setRoomInheritance).toHaveBeenCalledWith("PATIO", true);
  });

  it("turning off inheritance sends inherit: false", async () => {
    abrirStore({
      inheritsGroup: true,
      group: { id: "g-voz", name: "Salas de voz", permissions: {} },
    });
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    expect(screen.getByTestId("room-inherit-group")).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByTestId("room-inherit-group"));
    expect(rooms.setRoomInheritance).toHaveBeenCalledWith("PATIO", false);
  });

  it("room outside group warns that there is nowhere to inherit from", () => {
    abrirStore({ group: null });
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    expect(screen.getByTestId("no-group-to-inherit")).toBeInTheDocument();
    expect(screen.queryByTestId("room-inherit-group")).toBeNull();
  });

  it("when the room inherits, the value that comes from the group appears", () => {
    abrirStore({
      inheritsGroup: true,
      group: { id: "g-voz", name: "Salas de voz", permissions: { "@all": { conversar: "negar" } } },
    });
    render(<RoomPermissionsModal code="PATIO" onClose={() => {}} />);
    expect(screen.getByTestId("room-permission-conversar-of-group")).toHaveTextContent(
      /do grupo: negar/i,
    );
  });

  it("in the group, changes go to the group and not to the room", async () => {
    useRoomPermissions.setState({
      ...VAZIO,
      target: { type: "group", id: "g-voz", name: "Salas de voz" },
      roles: [membro],
      members: [{ accountId: "c1", userName: "marina", owner: false }],
    });
    render(
      <RoomPermissionsModal
        code={null}
        group={{ id: "g-voz", nome: "Salas de voz" }}
        onClose={() => {}}
      />,
    );
    expect(rooms.openGroupPermissions).toHaveBeenCalledWith("g-voz", "Salas de voz");
    // The group screen does not delete the room or offer inheritance.
    expect(screen.queryByTestId("room-delete-message")).toBeNull();
    expect(screen.queryByTestId("room-inherit-group")).toBeNull();
    await userEvent.click(screen.getByTestId("room-permission-@all-acessar-negar"));
    expect(rooms.setGroupPermission).toHaveBeenCalledWith(
      "g-voz",
      "@all",
      "acessar",
      "negar",
    );
    expect(rooms.setRoomPermission).not.toHaveBeenCalled();
  });
});
