import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCamera } from "@/stores/camera";
import { QUALIDADE_PADRAO } from "@/lib/webrtc/camera-quality";
import { createCameraActions, estadoDaCamera } from "./camera";

const getUserMedia = vi.fn();
const enumerateDevices = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  useCamera.setState({
    ligada: false,
    local: null,
    remotas: {},
    dispositivos: [],
    dispositivoId: "",
    qualidade: QUALIDADE_PADRAO,
    capacidades: null,
  });
  estadoDaCamera.stream = null;
  enumerateDevices.mockResolvedValue([
    { kind: "videoinput", deviceId: "cam-1", label: "Câmera do notebook" },
    { kind: "audioinput", deviceId: "mic-1", label: "Microfone" },
  ]);
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia, enumerateDevices },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  estadoDaCamera.stream = null;
});

function videoStream({
  id = "camera-1",
  deviceId = "cam-1",
  alturaMax = 1080,
  fpsMax = 30,
}: {
  id?: string;
  deviceId?: string;
  alturaMax?: number;
  fpsMax?: number;
} = {}) {
  const track = {
    id,
    kind: "video",
    readyState: "live",
    addEventListener: vi.fn(),
    stop: vi.fn(),
    applyConstraints: vi.fn(async () => {}),
    getCapabilities: () => ({
      width: { max: Math.round((alturaMax * 16) / 9) },
      height: { max: alturaMax },
      frameRate: { max: fpsMax },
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
    avisar: vi.fn(),
    anunciarPresenca: vi.fn(),
    atualizarTracks: vi.fn(async () => {}),
  });
}

describe("local camera", () => {
  it("turns on, reads the device limits and announces presence", async () => {
    const { stream } = videoStream();
    getUserMedia.mockResolvedValue(stream);
    const anunciarPresenca = vi.fn();
    const atualizarTracks = vi.fn(async () => {});
    const { alternarCamera } = createCameraActions({
      avisar: vi.fn(),
      anunciarPresenca,
      atualizarTracks,
    });

    await alternarCamera();

    expect(getUserMedia).toHaveBeenCalledWith({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      },
      audio: false,
    });
    expect(useCamera.getState().ligada).toBe(true);
    expect(useCamera.getState().local).toBe(stream);
    expect(useCamera.getState().capacidades).toEqual({
      larguraMax: 1920,
      alturaMax: 1080,
      fpsMax: 30,
    });
    expect(useCamera.getState().qualidade).toEqual({ altura: 720, fps: 30 });
    expect(useCamera.getState().dispositivos).toEqual([
      { id: "cam-1", nome: "Câmera do notebook" },
    ]);
    expect(estadoDaCamera.stream).toBe(stream);
    expect(atualizarTracks).toHaveBeenCalled();
    expect(anunciarPresenca).toHaveBeenCalled();
  });

  it("stops the tracks when turned off", async () => {
    const { track, stream } = videoStream();
    getUserMedia.mockResolvedValue(stream);
    const { alternarCamera } = actions();

    await alternarCamera();
    await alternarCamera();

    expect(track.stop).toHaveBeenCalled();
    expect(useCamera.getState().ligada).toBe(false);
    expect(useCamera.getState().local).toBeNull();
    expect(useCamera.getState().capacidades).toBeNull();
    expect(estadoDaCamera.stream).toBeNull();
  });

  it("switches the camera without losing the video", async () => {
    const first = videoStream({ id: "camera-1", deviceId: "cam-1" });
    const second = videoStream({
      id: "camera-2",
      deviceId: "cam-2",
      alturaMax: 480,
    });
    getUserMedia.mockResolvedValueOnce(first.stream);
    getUserMedia.mockResolvedValueOnce(second.stream);
    const { alternarCamera, escolherDispositivo } = actions();

    await alternarCamera();
    await escolherDispositivo("cam-2");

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
    expect(useCamera.getState().dispositivoId).toBe("cam-2");
    expect(useCamera.getState().local).toBe(second.stream);
    expect(useCamera.getState().capacidades).toEqual({
      larguraMax: 853,
      alturaMax: 480,
      fpsMax: 30,
    });
    expect(useCamera.getState().qualidade).toEqual({ altura: 480, fps: 30 });
  });

  it("changes the quality on the running track", async () => {
    const { track, stream } = videoStream({ fpsMax: 60 });
    getUserMedia.mockResolvedValue(stream);
    const { alternarCamera, escolherQualidade } = actions();

    await alternarCamera();
    await escolherQualidade({ altura: 1080, fps: 60 });

    expect(track.applyConstraints).toHaveBeenCalledWith({
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 60, max: 60 },
    });
    expect(useCamera.getState().qualidade).toEqual({ altura: 1080, fps: 60 });
    expect(useCamera.getState().local).toBe(stream);
  });

  it("remembers the chosen camera while the camera is off", async () => {
    const { escolherDispositivo } = actions();

    await escolherDispositivo("cam-2");

    expect(getUserMedia).not.toHaveBeenCalled();
    expect(useCamera.getState().dispositivoId).toBe("cam-2");
  });

  it("explains that the camera needs HTTPS when the browser has no media devices", async () => {
    vi.stubGlobal("navigator", {});
    const avisar = vi.fn();
    const { alternarCamera } = createCameraActions({
      avisar,
      anunciarPresenca: vi.fn(),
      atualizarTracks: vi.fn(async () => {}),
    });

    await alternarCamera();

    expect(getUserMedia).not.toHaveBeenCalled();
    expect(avisar).toHaveBeenCalledWith(expect.stringMatching(/HTTPS/i));
    expect(useCamera.getState().ligada).toBe(false);
  });

  it("explains when the device has no camera", async () => {
    getUserMedia.mockRejectedValue(
      Object.assign(new Error("sem câmera"), { name: "NotFoundError" }),
    );
    const avisar = vi.fn();
    const { alternarCamera } = createCameraActions({
      avisar,
      anunciarPresenca: vi.fn(),
      atualizarTracks: vi.fn(async () => {}),
    });

    await alternarCamera();

    expect(avisar).toHaveBeenCalledWith(expect.stringMatching(/Nenhuma câmera/i));
  });

  it("explains when the camera permission is denied", async () => {
    getUserMedia.mockRejectedValue(
      Object.assign(new Error("negado"), { name: "NotAllowedError" }),
    );
    const avisar = vi.fn();
    const { alternarCamera } = createCameraActions({
      avisar,
      anunciarPresenca: vi.fn(),
      atualizarTracks: vi.fn(async () => {}),
    });

    await alternarCamera();

    expect(useCamera.getState().ligada).toBe(false);
    expect(avisar).toHaveBeenCalledWith(expect.stringMatching(/câmera/i));
  });
});
