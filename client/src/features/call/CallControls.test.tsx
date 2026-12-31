import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useStreaming } from "@/stores/streaming";
import { useCamera } from "@/stores/camera";
import { CallControls } from "./CallControls";

vi.mock("@/lib/runtime", () => ({
  toggleMicrophone: vi.fn(),
  toggleDeafened: vi.fn(),
  toggleCamera: vi.fn(),
  leaveRoom: vi.fn(),
  stopStreaming: vi.fn(),
  startStreaming: vi.fn(),
  openScreenSelector: vi.fn(async () => true),
}));

const runtime = await import("@/lib/runtime");

const room = { code: "PATIO", roomName: "Pátio", description: "", icon: "⌁" };

describe("CallControls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAudio.setState({ muted: true, deafened: false });
    useCall.setState({
      connection: "connected",
      room: room,
      serverMuted: false,
      serverDeafened: false,
    });
    useStreaming.setState({ sharing: false });
    useCamera.setState({ enabled: false, local: null, remoteStreams: {} });
  });

  it("the microphone button tells what will happen when clicked", async () => {
    render(<CallControls settingsOpen={false} onToggleSettings={() => {}} />);
    const button = screen.getByTestId("microphone-button");
    expect(button).toHaveAccessibleName("Ligar microfone");
    await userEvent.click(button);
    expect(runtime.toggleMicrophone).toHaveBeenCalledOnce();

    act(() => useAudio.setState({ muted: false }));
    expect(screen.getByTestId("microphone-button")).toHaveAccessibleName("Desligar microfone");
  });

  it("a room that denies speaking explains why the microphone is off", () => {
    useAudio.setState({ muted: false });
    useCall.setState({ room: { ...room, canSpeak: false } });
    render(<CallControls settingsOpen={false} onToggleSettings={() => {}} />);
    const button = screen.getByTestId("microphone-button");
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleName("Sem permissão para falar nesta sala");
    expect(screen.getByTestId("status-detail")).toHaveTextContent(
      "Sem permissão para falar nesta sala",
    );
  });

  it("a moderator mute is visible in the status, not only in the button", () => {
    useAudio.setState({ muted: false });
    useCall.setState({ room, serverMuted: true });
    render(<CallControls settingsOpen={false} onToggleSettings={() => {}} />);
    const button = screen.getByTestId("microphone-button");
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleName("Silenciado por um moderador");
    expect(screen.getByTestId("status-detail")).toHaveTextContent(
      "Silenciado por um moderador",
    );
  });

  it("the gear is gone and a slim pull above the dock opens the drawer", async () => {
    const alternar = vi.fn();
    render(
      <CallControls settingsOpen={false} onToggleSettings={alternar} />,
    );
    expect(screen.queryByTestId("button-ajustes-de-audio")).toBeNull();
    const puxador = screen.getByTestId("open-audio-settings");
    expect(puxador).toHaveAccessibleName("Ajustes de áudio");
    expect(puxador).toHaveClass("audio-drawer-pull");
    expect(puxador.querySelector("svg")).not.toBeNull();
    await userEvent.click(puxador);
    expect(alternar).toHaveBeenCalledOnce();
  });

  it("disables screen sharing and sound while the audio drawer is open", () => {
    const props = {
      onToggleSettings: () => {},
      onToggleEffects: () => {},
    };
    const { rerender } = render(
      <CallControls settingsOpen={false} {...props} />,
    );
    expect(screen.getByTestId("screen-button")).toBeEnabled();
    expect(screen.getByTestId("effects-button")).toBeEnabled();

    rerender(<CallControls settingsOpen {...props} />);
    expect(screen.getByTestId("screen-button")).toBeDisabled();
    expect(screen.getByTestId("effects-button")).toBeDisabled();
  });

  it("shows the connection status in words", () => {
    useCall.setState({ connection: "reconnecting" });
    render(<CallControls settingsOpen={false} onToggleSettings={() => {}} />);
    expect(screen.getByTestId("status")).toHaveTextContent("Reconectando...");
    expect(screen.getByTestId("status-detail")).toHaveTextContent("microfone desligado");
  });

  it("without a room there is nothing to share and nowhere to leave", () => {
    useCall.setState({ room: null });
    render(<CallControls settingsOpen={false} onToggleSettings={() => {}} />);
    expect(screen.getByTestId("screen-button")).toBeDisabled();
    expect(screen.getByTestId("leave-button")).toBeDisabled();
  });

  it("camera button toggles the local camera", async () => {
    render(<CallControls settingsOpen={false} onToggleSettings={() => {}} />);
    const camera = screen.getByTestId("camera-button");
    expect(camera).toHaveAccessibleName("Ligar câmera");
    await userEvent.click(camera);
    expect(runtime.toggleCamera).toHaveBeenCalledOnce();

    act(() => useCamera.setState({ enabled: true }));
    expect(screen.getByTestId("camera-button")).toHaveAccessibleName("Desligar câmera");
  });

  it("on mobile the screen sharing button is hidden", () => {
    const original = navigator.userAgent;
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile",
    });
    try {
      render(<CallControls settingsOpen={false} onToggleSettings={() => {}} />);
      expect(screen.queryByTestId("screen-button")).toBeNull();
      expect(screen.getByTestId("camera-button")).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value: original,
      });
    }
  });

  it("shows the screen button in the native Android app", () => {
    const original = navigator.userAgent;
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile",
    });
    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: {},
    });
    try {
      render(
        <CallControls settingsOpen={false} onToggleSettings={() => {}} />,
      );
      expect(screen.getByTestId("screen-button")).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value: original,
      });
    }
  });

  it("sharing, the same button ends the stream", async () => {
    useStreaming.setState({ sharing: true });
    render(<CallControls settingsOpen={false} onToggleSettings={() => {}} />);
    await userEvent.click(screen.getByTestId("screen-button"));
    expect(runtime.stopStreaming).toHaveBeenCalledOnce();
    expect(runtime.openScreenSelector).not.toHaveBeenCalled();
  });

  it("in the browser the selector is the native one, and the stream starts directly", async () => {
    render(<CallControls settingsOpen={false} onToggleSettings={() => {}} />);
    await userEvent.click(screen.getByTestId("screen-button"));
    expect(runtime.openScreenSelector).toHaveBeenCalledOnce();
    expect(runtime.startStreaming).toHaveBeenCalledOnce();
  });

  it("opens the app center and respects the room app permission", async () => {
    useCall.setState({ rooms: [] });
    const openApps = vi.fn();
    const { rerender } = render(
      <CallControls
        settingsOpen={false}
        onToggleSettings={() => {}}
        onOpenApps={openApps}
      />,
    );
    const button = screen.getByTestId("apps-button");
    expect(button).toHaveAccessibleName("Aplicativos");
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(openApps).toHaveBeenCalledOnce();

    useCall.setState({ room: { ...room, canUseApps: false } });
    rerender(
      <CallControls
        settingsOpen={false}
        onToggleSettings={() => {}}
        onOpenApps={openApps}
      />,
    );
    expect(screen.getByTestId("apps-button")).toBeDisabled();
  });
});
