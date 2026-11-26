import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { RoomPasswordModal } from "./RoomPasswordModal";

vi.mock("@/lib/runtime", () => ({ joinRoom: vi.fn() }));
vi.mock("@/lib/chat/client", () => ({ openTextRoom: vi.fn() }));
const runtime = await import("@/lib/runtime");
const chat = await import("@/lib/chat/client");

const room = {
  code: "ENSAIO",
  roomName: "Ensaio",
  description: "",
  icon: "🔒",
  count: 0,
  protected: true,
};

describe("room password request", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCall.setState({ roomAskingPassword: null, rooms: [room] });
  });

  it("stays out of the way while no room asks for a password", () => {
    render(<RoomPasswordModal />);
    expect(screen.queryByTestId("room-password-modal")).not.toBeInTheDocument();
  });

  it("appears with the name of the room when the server asks for it", () => {
    useCall.getState().requestRoomPassword("ENSAIO", false);
    render(<RoomPasswordModal />);
    expect(screen.getByTestId("room-password-modal")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: /Ensaio/ })).toBeInTheDocument();
    expect(screen.queryByTestId("incorrect-password")).not.toBeInTheDocument();
  });

  it("enter the room with the password entered", async () => {
    useCall.getState().requestRoomPassword("ENSAIO", false);
    render(<RoomPasswordModal />);
    await userEvent.type(screen.getByTestId("join-password"), "segredo");
    await userEvent.click(screen.getByTestId("confirm-room-password"));
    expect(runtime.joinRoom).toHaveBeenCalledWith("ENSAIO", "segredo");
  });

  it("text room: open the channel instead of joining the call", async () => {
    useCall.setState({
      roomAskingPassword: { code: "ENSAIO", wrongAttempt: false, text: true },
    });
    render(<RoomPasswordModal />);
    await userEvent.type(screen.getByTestId("join-password"), "segredo");
    await userEvent.click(screen.getByTestId("confirm-room-password"));
    expect(chat.openTextRoom).toHaveBeenCalledWith("ENSAIO", "segredo");
    expect(runtime.joinRoom).not.toHaveBeenCalled();
  });

  it("tells you when the password was wrong and clears the field", () => {
    useCall.getState().requestRoomPassword("ENSAIO", true);
    render(<RoomPasswordModal />);
    expect(screen.getByTestId("incorrect-password")).toBeInTheDocument();
    expect(screen.getByTestId("join-password")).toHaveValue("");
  });

  it("disappears when input is accepted", () => {
    useCall.getState().requestRoomPassword("ENSAIO", false);
    render(<RoomPasswordModal />);
    act(() => useCall.getState().closePasswordPrompt());
    expect(screen.queryByTestId("room-password-modal")).not.toBeInTheDocument();
  });
});
