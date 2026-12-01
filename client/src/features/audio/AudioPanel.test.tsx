import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { AudioPanel } from "./AudioPanel";

const turn = vi.hoisted(() => ({ tem: false }));
const switches = vi.hoisted(() => ({ microphone: vi.fn(), output: vi.fn(), mode: vi.fn() }));

vi.mock("@/lib/runtime", () => ({
  hasTurn: () => turn.tem,
  audioDiagnostics: () => ({ context: null, microphone: null, stream: null }),
  protectionState: () => ({ canceller: null, cancellationActive: false }),
  adjustMicrophoneGain: vi.fn(),
  adjustSensitivity: vi.fn(),
  adjustMasterVolume: vi.fn(),
  changeMicrophonePreferences: vi.fn(),
  microphoneLevel: () => 0,
  changeMicrophone: switches.microphone,
  changeOutput: switches.output,
  changeSuppressionMode: switches.mode,
}));

const ancora = () => new DOMRect(10, 10, 40, 40);

describe("audio panel: connection status", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("and confirms when TURN is configured", () => {
    turn.tem = true;
    render(<AudioPanel anchor={ancora()} onClose={() => {}} />);
    expect(screen.getByTestId("turn-status")).toHaveTextContent(
      "TURN configurado",
    );
  });
});

describe("audio panel: devices", () => {
  const aparelhos = [
    // Chromium also lists pseudo-devices: the panel already has "Default".
    { kind: "audioinput", deviceId: "default", label: "Padrão - Microfone" },
    { kind: "audioinput", deviceId: "mic-usb", label: "Microfone USB" },
    { kind: "audioinput", deviceId: "mic-sem-nome", label: "" },
    { kind: "audiooutput", deviceId: "default", label: "Padrão - Alto-falantes" },
    { kind: "audiooutput", deviceId: "communications", label: "Comunicação" },
    { kind: "audiooutput", deviceId: "fone", label: "Fone" },
    { kind: "videoinput", deviceId: "cam", label: "Câmera" },
    // Virtual PC sound capture devices are not microphones.
    { kind: "audioinput", deviceId: "virtual", label: "Vertice-system-audio" },
    { kind: "audiooutput", deviceId: "mix", label: "Vertice-mix" },
  ];
  let aoMudar: (() => void) | null = null;

  beforeEach(() => {
    switches.microphone.mockReset();
    switches.output.mockReset();
    useAudio.setState({ microphoneId: "", outputId: "" });
    vi.stubGlobal("navigator", {
      ...navigator,
      mediaDevices: {
        enumerateDevices: vi.fn().mockResolvedValue(aparelhos),
        addEventListener: (_: string, f: () => void) => (aoMudar = f),
        removeEventListener: () => (aoMudar = null),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const open = async () => {
    render(<AudioPanel anchor={ancora()} onClose={() => {}} />);
    await act(async () => {});
  };
  const opcoes = (testId: string) =>
    [...screen.getByTestId<HTMLSelectElement>(testId).options].map((o) => o.textContent);

  it("list microphones and outputs, with system default first", async () => {
    await open();
    expect(opcoes("microphone-device")).toEqual([
      "Padrão do sistema",
      "Microfone USB",
      "Microfone 2",
    ]);
    expect(opcoes("output-device")).toEqual(["Padrão do sistema", "Fone"]);
  });

  it("switches noise suppression between browser and off", async () => {
    useAudio.setState({ noiseSuppressionMode: "web" });
    await open();
    fireEvent.click(screen.getByTestId("suppression-off"));
    expect(switches.mode).toHaveBeenCalledWith("off");
  });

  it("choosing a device really changes", async () => {
    await open();
    fireEvent.change(screen.getByTestId("microphone-device"), {
      target: { value: "mic-usb" },
    });
    fireEvent.change(screen.getByTestId("output-device"), {
      target: { value: "fone" },
    });
    expect(switches.microphone).toHaveBeenCalledWith("mic-usb");
    expect(switches.output).toHaveBeenCalledWith("fone");
  });

  it("saved device that disappeared appears as the default", async () => {
    useAudio.setState({ microphoneId: "mic-desplugado" });
    await open();
    expect(screen.getByTestId<HTMLSelectElement>("microphone-device").value).toBe("");
  });

  it("comes with devices plugged in with the panel open", async () => {
    await open();
    aparelhos.push({ kind: "audiooutput", deviceId: "hdmi", label: "HDMI" });
    await act(async () => aoMudar?.());
    expect(opcoes("output-device")).toContain("HDMI");
  });
});

describe("audio drawer", () => {
  afterEach(() => vi.useRealTimers());

  it("brings the call controls with the drawer and closes by the pull", () => {
    const close = vi.fn();
    render(
      <AudioPanel
        anchor={ancora()}
        onClose={close}
        controls={<button data-testid="top-controls">controles</button>}
      />,
    );
    expect(screen.getByTestId("top-controls")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("close-audio-panel"));
    expect(close).toHaveBeenCalledOnce();
  });

  it("animates out before unmounting", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <AudioPanel anchor={ancora()} onClose={() => {}} />,
    );
    rerender(<AudioPanel anchor={null} onClose={() => {}} />);
    expect(screen.getByTestId("audio-panel")).toHaveClass("is-closing");

    act(() => vi.advanceTimersByTime(250));
    expect(screen.queryByTestId("audio-panel")).toBeNull();
  });

  it("closes with Escape", () => {
    const close = vi.fn();
    render(<AudioPanel anchor={ancora()} onClose={close} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(close).toHaveBeenCalledOnce();
  });
});
