import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useApps } from "@/stores/apps";
import { useCall } from "@/stores/call";
import type { Room } from "@/types/signaling";

const startApp = vi.fn();
const joinApp = vi.fn();
const endApp = vi.fn();
const leaveApp = vi.fn();
vi.mock("@/lib/runtime", () => ({
  startApp: (...args: unknown[]) => startApp(...args),
  joinApp: (...args: unknown[]) => joinApp(...args),
  endApp: (...args: unknown[]) => endApp(...args),
  leaveApp: (...args: unknown[]) => leaveApp(...args),
  sendAppMessage: vi.fn(() => true),
  saveAppSnapshot: vi.fn(() => true),
}));

const { AppCenter } = await import("./AppCenter");
const { AppInvite } = await import("./AppInvite");
const { AppPanel } = await import("./AppPanel");
const { useApps: appsStore } = await import("@/stores/apps");

const room: Room = {
  code: "PATIO",
  roomName: "Pátio",
  description: "",
  icon: "⌁",
  canUseApps: true,
};

const session = {
  id: "s1",
  appId: "quiz",
  hostId: "ana",
  hostName: "Ana",
  participants: [{ id: "ana", name: "Ana" }],
};

describe("app components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useApps.getState().reset();
    useCall.setState({
      room,
      rooms: [{ ...room, count: 1 }],
      myId: "ana",
      name: "Ana",
    });
  });

  it("shows the built-in catalog and starts an app in the room", () => {
    const onClose = vi.fn();
    render(<AppCenter open onClose={onClose} />);
    expect(screen.getByTestId("app-center")).toBeInTheDocument();
    expect(screen.getByTestId("app-card-quiz")).toHaveTextContent("Quiz");
    expect(screen.getByTestId("app-card-tictactoe")).toHaveTextContent(
      "Jogo da Velha",
    );
    fireEvent.click(screen.getByTestId("app-action-quiz"));
    expect(startApp).toHaveBeenCalledWith("quiz");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("disables apps when the room denies usar_apps or there is no room", () => {
    useCall.setState({
      room: { ...room, canUseApps: false },
      rooms: [{ ...room, count: 1, canUseApps: false }],
    });
    const { rerender } = render(<AppCenter open onClose={() => {}} />);
    expect(screen.getByTestId("app-no-permission")).toBeInTheDocument();
    expect(screen.getByTestId("app-action-quiz")).toBeDisabled();

    useCall.setState({ room: null, rooms: [] });
    rerender(<AppCenter open onClose={() => {}} />);
    expect(screen.getByTestId("app-action-quiz")).toBeDisabled();
  });

  it("shows the active session, joins it and lets the host end it", () => {
    appsStore.getState().setSession(session);
    const onClose = vi.fn();
    render(<AppCenter open onClose={onClose} />);
    const active = screen.getByTestId("app-active");
    expect(active).toHaveTextContent("Quiz");
    expect(screen.getByTestId("app-action-quiz")).toBeDisabled();
    fireEvent.click(screen.getByTestId("app-active-enter"));
    expect(joinApp).toHaveBeenCalledWith("s1");
    expect(onClose).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByTestId("app-active-end"));
    expect(endApp).toHaveBeenCalledWith("s1");
  });

  it("returns to the running app when already joined", () => {
    appsStore.getState().joinedSession(session, null);
    appsStore.getState().setPanelOpen(false);
    render(<AppCenter open onClose={() => {}} />);
    fireEvent.click(screen.getByTestId("app-active-enter"));
    expect(appsStore.getState().panelOpen).toBe(true);
    expect(joinApp).not.toHaveBeenCalled();
  });

  it("invite joins or dismisses without opening for the host", () => {
    appsStore.getState().setSession(session);
    useCall.setState({ myId: "bia" });
    const { rerender } = render(<AppInvite />);
    expect(screen.getByTestId("app-invite")).toHaveTextContent("Ana abriu Quiz");
    fireEvent.click(screen.getByTestId("app-invite-join"));
    expect(joinApp).toHaveBeenCalledWith("s1");

    fireEvent.click(screen.getByTestId("app-invite-dismiss"));
    rerender(<AppInvite />);
    expect(screen.queryByTestId("app-invite")).toBeNull();
  });

  it("panel embeds the app in a sandboxed iframe without same-origin", () => {
    appsStore.getState().joinedSession(session, null);
    render(<AppPanel />);
    const frame = screen.getByTestId("app-frame");
    expect(frame).toHaveAttribute("sandbox", "allow-scripts");
    expect(frame.getAttribute("src")).toContain("/apps/quiz/index.html");
    expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(screen.getByTestId("app-loading")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("app-leave"));
    expect(leaveApp).toHaveBeenCalledWith("s1");
  });

  it("panel bridges init, events and app messages through a private MessageChannel", async () => {
    class FakePort {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      peer: FakePort | null = null;
      sent: unknown[] = [];
      start() {}
      close() {}
      postMessage(data: unknown) {
        this.sent.push(data);
        this.peer?.onmessage?.({ data });
      }
    }
    class FakeChannel {
      port1 = new FakePort();
      port2 = new FakePort();
      constructor() {
        this.port1.peer = this.port2;
        this.port2.peer = this.port1;
      }
    }
    const runtime = await import("@/lib/runtime");
    vi.mocked(runtime.sendAppMessage).mockClear();
    vi.mocked(runtime.saveAppSnapshot).mockClear();
    vi.stubGlobal("MessageChannel", FakeChannel);
    appsStore.getState().joinedSession(session, { phase: "ready" });
    const { unmount } = render(<AppPanel />);
    const frame = screen.getByTestId("app-frame") as HTMLIFrameElement;
    const postMessage = vi.fn();
    const source = { postMessage } as unknown as Window;
    Object.defineProperty(frame, "contentWindow", {
      value: source,
      configurable: true,
    });

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source,
          data: { type: "vertice-app:ready" },
        }),
      );
    });
    expect(postMessage).toHaveBeenCalledOnce();
    const [init, targetOrigin, transfer] = postMessage.mock.calls[0] as [
      { type: string; context: { appId: string; isHost: boolean }; snapshot: unknown },
      string,
      [FakePort],
    ];
    expect(targetOrigin).toBe("*");
    expect(init.type).toBe("vertice-app:init");
    expect(init.context).toMatchObject({ appId: "quiz", isHost: true });
    expect(init.snapshot).toEqual({ phase: "ready" });
    expect(screen.queryByTestId("app-loading")).toBeNull();
    const port2 = transfer[0];

    // App -> parent: event and snapshot go to the runtime actions.
    port2.postMessage({ type: "vertice-app:send", data: { kind: "state" } });
    expect(runtime.sendAppMessage).toHaveBeenCalledWith({ kind: "state" });
    port2.postMessage({ type: "vertice-app:snapshot", data: { board: [] } });
    expect(runtime.saveAppSnapshot).toHaveBeenCalledWith({ board: [] });

    // Parent -> app: room events queued by the runtime are forwarded to the port.
    const port1 = port2.peer!;
    act(() => appsStore.getState().receiveEvent("bia", { kind: "move", index: 4 }));
    expect(port1.sent).toContainEqual({
      type: "vertice-app:event",
      from: "bia",
      data: { kind: "move", index: 4 },
    });
    unmount();
    vi.unstubAllGlobals();
  });
});
