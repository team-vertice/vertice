import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCamera } from "@/stores/camera";
import { AjustesDaCamera } from "./CameraSettings";

const listarCameras = vi.fn(async () => {});
const escolherCamera = vi.fn(async (_id: string) => {});
const escolherQualidadeDaCamera = vi.fn(async (_qualidade: unknown) => {});

vi.mock("@/lib/runtime", () => ({
  listarCameras: () => listarCameras(),
  escolherCamera: (id: string) => escolherCamera(id),
  escolherQualidadeDaCamera: (qualidade: unknown) =>
    escolherQualidadeDaCamera(qualidade),
}));

describe("AjustesDaCamera", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCamera.setState({
      ligada: true,
      local: null,
      remotas: {},
      dispositivos: [
        { id: "cam-1", nome: "Câmera do notebook" },
        { id: "cam-2", nome: "Câmera USB" },
      ],
      dispositivoId: "cam-1",
      qualidade: { altura: 720, fps: 30 },
      capacidades: { larguraMax: 1920, alturaMax: 1080, fpsMax: 60 },
    });
  });

  it("shows the gear and only opens the device/quality popover on click", () => {
    render(<AjustesDaCamera />);
    const engrenagem = screen.getByTestId("ajustes-camera");
    expect(engrenagem).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("ajustes-camera-popover")).toBeNull();

    fireEvent.click(engrenagem);

    expect(engrenagem).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("ajustes-camera-popover")).toBeTruthy();
    expect(listarCameras).toHaveBeenCalled();
    expect(screen.getByTestId("camera-dispositivo")).toHaveValue("cam-1");
    expect(
      screen.getByRole("option", { name: "Câmera do notebook" }),
    ).toBeTruthy();
  });

  it("chooses another device and another quality supported by it", () => {
    render(<AjustesDaCamera />);
    fireEvent.click(screen.getByTestId("ajustes-camera"));

    fireEvent.change(screen.getByTestId("camera-dispositivo"), {
      target: { value: "cam-2" },
    });
    expect(escolherCamera).toHaveBeenCalledWith("cam-2");

    const qualidade = screen.getByTestId("camera-qualidade");
    // 1080p60 is the top of this device; 60 fps is not offered at 720p.
    expect(
      screen.queryByRole("option", { name: "720p · 60 fps" }),
    ).toBeNull();
    fireEvent.change(qualidade, { target: { value: "1080x60" } });
    expect(escolherQualidadeDaCamera).toHaveBeenCalledWith({
      altura: 1080,
      fps: 60,
    });
  });

  it("keeps focus on the quality selector when the quality changes", () => {
    render(<AjustesDaCamera />);
    fireEvent.click(screen.getByTestId("ajustes-camera"));
    const qualidade = screen.getByTestId("camera-qualidade");
    qualidade.focus();
    act(() =>
      useCamera.setState({ qualidade: { altura: 1080, fps: 60 } }),
    );
    expect(document.activeElement).toBe(qualidade);
  });

  it("shows the device limits so the quality options make sense", () => {
    render(<AjustesDaCamera />);
    fireEvent.click(screen.getByTestId("ajustes-camera"));
    expect(screen.getByTestId("camera-limites").textContent).toContain(
      "1920×1080",
    );
    expect(screen.getByTestId("camera-limites").textContent).toContain("60 fps");
  });

  it("Esc closes the popover", () => {
    render(<AjustesDaCamera />);
    fireEvent.click(screen.getByTestId("ajustes-camera"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("ajustes-camera-popover")).toBeNull();
  });
});
