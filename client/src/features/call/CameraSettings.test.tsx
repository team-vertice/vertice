import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCamera } from "@/stores/camera";
import { CameraSettings } from "./CameraSettings";

const listCameras = vi.fn(async () => {});
const selectCamera = vi.fn(async (_id: string) => {});
const selectCameraQuality = vi.fn(async (_quality: unknown) => {});

vi.mock("@/lib/runtime", () => ({
  listCameras: () => listCameras(),
  selectCamera: (id: string) => selectCamera(id),
  selectCameraQuality: (quality: unknown) => selectCameraQuality(quality),
}));

describe("CameraSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCamera.setState({
      enabled: true,
      local: null,
      remoteStreams: {},
      devices: [
        { id: "cam-1", name: "Notebook camera" },
        { id: "cam-2", name: "USB camera" },
      ],
      deviceId: "cam-1",
      quality: { height: 720, fps: 30 },
      capabilities: { maxWidth: 1920, maxHeight: 1080, maxFps: 60 },
    });
  });

  it("shows the gear and only opens the device/quality popover on click", () => {
    render(<CameraSettings />);
    const gear = screen.getByTestId("camera-settings");
    expect(gear).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("camera-settings-popover")).toBeNull();

    fireEvent.click(gear);

    expect(gear).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("camera-settings-popover")).toBeTruthy();
    expect(listCameras).toHaveBeenCalled();
    expect(screen.getByTestId("camera-device")).toHaveValue("cam-1");
    expect(
      screen.getByRole("option", { name: "Notebook camera" }),
    ).toBeTruthy();
  });

  it("chooses another device and another quality supported by it", () => {
    render(<CameraSettings />);
    fireEvent.click(screen.getByTestId("camera-settings"));

    fireEvent.change(screen.getByTestId("camera-device"), {
      target: { value: "cam-2" },
    });
    expect(selectCamera).toHaveBeenCalledWith("cam-2");

    const quality = screen.getByTestId("camera-quality");
    // 1080p60 is the top of this device; 60 fps is not offered at 720p.
    expect(
      screen.queryByRole("option", { name: "720p · 60 fps" }),
    ).toBeNull();
    fireEvent.change(quality, { target: { value: "1080x60" } });
    expect(selectCameraQuality).toHaveBeenCalledWith({
      height: 1080,
      fps: 60,
    });
  });

  it("keeps focus on the quality selector when the quality changes", () => {
    render(<CameraSettings />);
    fireEvent.click(screen.getByTestId("camera-settings"));
    const quality = screen.getByTestId("camera-quality");
    quality.focus();
    act(() =>
      useCamera.setState({ quality: { height: 1080, fps: 60 } }),
    );
    expect(document.activeElement).toBe(quality);
  });

  it("shows the device limits so the quality options make sense", () => {
    render(<CameraSettings />);
    fireEvent.click(screen.getByTestId("camera-settings"));
    expect(screen.getByTestId("camera-limits").textContent).toContain(
      "1920×1080",
    );
    expect(screen.getByTestId("camera-limits").textContent).toContain("60 fps");
  });

  it("Esc closes the popover", () => {
    render(<CameraSettings />);
    fireEvent.click(screen.getByTestId("camera-settings"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("camera-settings-popover")).toBeNull();
  });
});
