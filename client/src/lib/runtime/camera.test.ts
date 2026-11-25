import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCamera } from "@/stores/camera";
import { DEFAULT_CAMERA_QUALITY } from "@/lib/webrtc/camera-quality";
import { createCameraActions, cameraState } from "./camera";

const getUserMedia = vi.fn();
const enumerateDevices = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  useCamera.setState({
    enabled: false,
    local: null,
    remoteStreams: {},
    devices: [],
    deviceId: "",
    quality: DEFAULT_CAMERA_QUALITY,
    capabilities: null,
  });
  cameraState.stream = null;
  enumerateDevices.mockResolvedValue([
    { kind: "videoinput", deviceId: "cam-1", label: "Notebook camera" },
    { kind: "audioinput", deviceId: "mic-1", label: "Microphone" },
  ]);
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia, enumerateDevices },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  cameraState.stream = null;
});

function videoStream({
  id = "camera-1",
  deviceId = "cam-1",
  maxHeight = 1080,
  maxFps = 30,
}: {
  id?: string;
  deviceId?: string;
  maxHeight?: number;
  maxFps?: number;
} = {}) {
  const track = {
    id,
    kind: "video",
    readyState: "live",
    addEventListener: vi.fn(),
    stop: vi.fn(),
    applyConstraints: vi.fn(async () => {}),
    getCapabilities: () => ({
      width: { max: Math.round((maxHeight * 16) / 9) },
      height: { max: maxHeight },
      frameRate: { max: maxFps },
    }),
    getSettings: () => ({ deviceId, width: 1280, height: 720, frameRate: 30 }),
  } as unknown as MediaStreamTrack;
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  return { track, stream };
}

function actions() {
  return createCameraActions({
    notify: vi.fn(),
    announcePresence: vi.fn(),
    updateTracks: vi.fn(async () => {}),
  });
}

describe("local camera", () => {
  it("turns on, reads the device limits and announces presence", async () => {
    const { stream } = videoStream();
    getUserMedia.mockResolvedValue(stream);
    const announcePresence = vi.fn();
    const updateTracks = vi.fn(async () => {});
    const { toggleCamera } = createCameraActions({
      notify: vi.fn(),
      announcePresence,
      updateTracks,
    });

    await toggleCamera();

    expect(getUserMedia).toHaveBeenCalledWith({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      },
      audio: false,
    });
    expect(useCamera.getState().enabled).toBe(true);
    expect(useCamera.getState().local).toBe(stream);
    expect(useCamera.getState().capabilities).toEqual({
      maxWidth: 1920,
      maxHeight: 1080,
      maxFps: 30,
    });
    expect(useCamera.getState().quality).toEqual({ height: 720, fps: 30 });
    expect(useCamera.getState().devices).toEqual([
      { id: "cam-1", name: "Notebook camera" },
    ]);
    expect(cameraState.stream).toBe(stream);
    expect(updateTracks).toHaveBeenCalled();
    expect(announcePresence).toHaveBeenCalled();
  });

  it("stops the tracks when turned off", async () => {
    const { track, stream } = videoStream();
    getUserMedia.mockResolvedValue(stream);
    const { toggleCamera } = actions();

    await toggleCamera();
    await toggleCamera();

    expect(track.stop).toHaveBeenCalled();
    expect(useCamera.getState().enabled).toBe(false);
    expect(useCamera.getState().local).toBeNull();
    expect(useCamera.getState().capabilities).toBeNull();
    expect(cameraState.stream).toBeNull();
  });

  it("switches the camera without losing the video", async () => {
    const first = videoStream({ id: "camera-1", deviceId: "cam-1" });
    const second = videoStream({
      id: "camera-2",
      deviceId: "cam-2",
      maxHeight: 480,
    });
    getUserMedia.mockResolvedValueOnce(first.stream);
    getUserMedia.mockResolvedValueOnce(second.stream);
    const { toggleCamera, selectDevice } = actions();

    await toggleCamera();
    await selectDevice("cam-2");

    expect(getUserMedia).toHaveBeenLastCalledWith({
      video: {
        deviceId: { ideal: "cam-2" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      },
      audio: false,
    });
    expect(first.track.stop).toHaveBeenCalled();
    expect(useCamera.getState().deviceId).toBe("cam-2");
    expect(useCamera.getState().local).toBe(second.stream);
    expect(useCamera.getState().capabilities).toEqual({
      maxWidth: 853,
      maxHeight: 480,
      maxFps: 30,
    });
    expect(useCamera.getState().quality).toEqual({ height: 480, fps: 30 });
  });

  it("changes the quality on the running track", async () => {
    const { track, stream } = videoStream({ maxFps: 60 });
    getUserMedia.mockResolvedValue(stream);
    const { toggleCamera, selectQuality } = actions();

    await toggleCamera();
    await selectQuality({ height: 1080, fps: 60 });

    expect(track.applyConstraints).toHaveBeenCalledWith({
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 60, max: 60 },
    });
    expect(useCamera.getState().quality).toEqual({ height: 1080, fps: 60 });
    expect(useCamera.getState().local).toBe(stream);
  });

  it("remembers the chosen camera while the camera is off", async () => {
    const { selectDevice } = actions();

    await selectDevice("cam-2");

    expect(getUserMedia).not.toHaveBeenCalled();
    expect(useCamera.getState().deviceId).toBe("cam-2");
  });

  it("explains that the camera needs HTTPS when the browser has no media devices", async () => {
    vi.stubGlobal("navigator", {});
    const notify = vi.fn();
    const { toggleCamera } = createCameraActions({
      notify,
      announcePresence: vi.fn(),
      updateTracks: vi.fn(async () => {}),
    });

    await toggleCamera();

    expect(getUserMedia).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.stringMatching(/HTTPS/i));
    expect(useCamera.getState().enabled).toBe(false);
  });

  it("explains when the device has no camera", async () => {
    getUserMedia.mockRejectedValue(
      Object.assign(new Error("no camera"), { name: "NotFoundError" }),
    );
    const notify = vi.fn();
    const { toggleCamera } = createCameraActions({
      notify,
      announcePresence: vi.fn(),
      updateTracks: vi.fn(async () => {}),
    });

    await toggleCamera();

    expect(notify).toHaveBeenCalledWith(expect.stringMatching(/Nenhuma câmera/i));
  });

  it("explains when the camera permission is denied", async () => {
    getUserMedia.mockRejectedValue(
      Object.assign(new Error("denied"), { name: "NotAllowedError" }),
    );
    const notify = vi.fn();
    const { toggleCamera } = createCameraActions({
      notify,
      announcePresence: vi.fn(),
      updateTracks: vi.fn(async () => {}),
    });

    await toggleCamera();

    expect(useCamera.getState().enabled).toBe(false);
    expect(notify).toHaveBeenCalledWith(expect.stringMatching(/câmera/i));
  });
});
