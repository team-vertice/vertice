import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { CreateRoomModal } from "./CreateRoomModal";

vi.mock("@/lib/runtime", () => ({ createRoom: vi.fn() }));
const runtime = await import("@/lib/runtime");

describe("room creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      vpn: {},
    };
    // Account (server or local): permanent by default. Guest: always temporary.
    useCall.setState({ mode: "servidor", vpnAvailable: true, account: true });
  });

  afterEach(() => {
    delete (window as unknown as { vertice?: unknown }).vertice;
  });

  it("creates without password when no password is requested", async () => {
    render(<CreateRoomModal open onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("confirm-new-room"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      name: undefined,
      type: "voz",
      code: undefined,
      password: undefined,
      temporary: false,
    });
  });

  it("the password field only appears when requested", async () => {
    render(<CreateRoomModal open onClose={() => {}} />);
    expect(screen.queryByTestId("new-room-password")).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId("room-with-password"));
    expect(screen.getByTestId("new-room-password")).toBeInTheDocument();
  });

  it("does not create a room with a password that is too short", async () => {
    render(<CreateRoomModal open onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("room-with-password"));
    await userEvent.type(screen.getByTestId("new-room-password"), "abc");
    expect(screen.getByTestId("confirm-new-room")).toBeDisabled();
    expect(screen.getByTestId("short-password")).toBeInTheDocument();
    expect(runtime.createRoom).not.toHaveBeenCalled();
  });

  it("takes name and temporary flag", async () => {
    render(<CreateRoomModal open onClose={() => {}} />);
    await userEvent.type(screen.getByTestId("new-room-name"), "Sala do Cesar");
    await userEvent.click(screen.getByTestId("temporary-room"));
    await userEvent.click(screen.getByTestId("confirm-new-room"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      name: "Sala do Cesar",
      type: "voz",
      code: undefined,
      password: undefined,
      temporary: true,
    });
  });

  it("local account can choose a permanent voice room", async () => {
    useCall.setState({ mode: "local", account: true });
    render(<CreateRoomModal open onClose={() => {}} />);
    const caixa = screen.getByTestId("temporary-room");
    expect(caixa).not.toBeChecked();
    expect(caixa).not.toBeDisabled();
    await userEvent.click(screen.getByTestId("confirm-new-room"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      name: undefined,
      type: "voz",
      code: undefined,
      password: undefined,
      temporary: false,
    });
  });

  it("guest does not choose: the room is already temporary", async () => {    useCall.setState({ mode: "servidor", account: false });
    render(<CreateRoomModal open onClose={() => {}} />);
    const caixa = screen.getByTestId("temporary-room");
    expect(caixa).toBeChecked();
    expect(caixa).toBeDisabled();
    await userEvent.click(screen.getByTestId("confirm-new-room"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      name: undefined,
      type: "voz",
      code: undefined,
      password: undefined,
      temporary: true,
    });
  });

  it("text room notifies the guy to the server", async () => {
    render(<CreateRoomModal open onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("room-type-text"));
    await userEvent.type(screen.getByTestId("new-room-name"), "Mural");
    await userEvent.click(screen.getByTestId("confirm-new-room"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      name: "Mural",
      type: "texto",
      code: undefined,
      password: undefined,
      temporary: false,
    });
  });

  it("text room is not temporary: the box is locked and unchecked", async () => {
    render(<CreateRoomModal open onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("room-type-text"));
    const caixa = screen.getByTestId("temporary-room");
    expect(caixa).not.toBeChecked();
    expect(caixa).toBeDisabled();
  });

  it("guest does not create text room (no way to delete it)", () => {
    useCall.setState({ mode: "servidor", account: false });
    render(<CreateRoomModal open onClose={() => {}} />);
    expect(screen.getByTestId("room-type-text")).toBeDisabled();
  });

  it("creates a VPN room with the chosen capacity", async () => {
    render(<CreateRoomModal open onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("room-vpn"));
    await userEvent.selectOptions(screen.getByTestId("vpn-limit"), "4");
    await userEvent.click(screen.getByTestId("confirm-new-room"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      name: undefined,
      type: "voz",
      code: undefined,
      password: undefined,
      temporary: false,
      vpn: { active: true, capacity: 4 },
    });
  });

  it("does not offer VPN in the browser", () => {
    delete (window as unknown as { vertice?: unknown }).vertice;
    render(<CreateRoomModal open onClose={() => {}} />);
    expect(screen.queryByTestId("room-vpn")).not.toBeInTheDocument();
  });

  it("does not offer VPN on a local server", () => {
    useCall.setState({ mode: "local", vpnAvailable: false, account: true });
    render(<CreateRoomModal open onClose={() => {}} />);
    expect(screen.queryByTestId("room-vpn")).not.toBeInTheDocument();
  });

  it("does not offer VPN for text rooms", async () => {
    render(<CreateRoomModal open onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("room-type-text"));
    expect(screen.queryByTestId("room-vpn")).not.toBeInTheDocument();
  });

  it("takes code and password to the server", async () => {
    const aoFechar = vi.fn();
    render(<CreateRoomModal open onClose={aoFechar} />);
    await userEvent.type(screen.getByTestId("new-room-code"), "ensaio");
    await userEvent.click(screen.getByTestId("room-with-password"));
    await userEvent.type(screen.getByTestId("new-room-password"), "segredo");
    await userEvent.click(screen.getByTestId("confirm-new-room"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      name: undefined,
      type: "voz",
      code: "ensaio",
      password: "segredo",
      temporary: false,
    });
    expect(aoFechar).toHaveBeenCalled();
  });
});
