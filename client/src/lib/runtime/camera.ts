// Local camera: capture the default camera, keep the stream for the peer
// connections and announce presence. Audio stays in the microphone path.
import { i18n } from "@/i18n";
import { useCamera } from "@/stores/camera";
import {
  DEFAULT_CAMERA_QUALITY,
  fitQualityToCapabilities,
  type CameraCapabilities,
  type CameraQuality,
} from "@/lib/webrtc/camera-quality";

export const cameraState: { stream: MediaStream | null } = {
  stream: null,
};

/** Reads what the device can deliver; older browsers fall back to the settings. */
export function capabilitiesFromTrack(track: MediaStreamTrack): CameraCapabilities {
  let capabilities: MediaTrackCapabilities | undefined;
  try {
    capabilities = track.getCapabilities?.();
  } catch {
    capabilities = undefined;
  }
  const settings = track.getSettings?.() ?? {};
  const height = Number(capabilities?.height?.max ?? settings.height ?? 0);
  const width = Number(capabilities?.width?.max ?? settings.width ?? 0);
  const fps = Number(capabilities?.frameRate?.max ?? settings.frameRate ?? 0);
  const finalHeight = height > 0 ? Math.round(height) : DEFAULT_CAMERA_QUALITY.height;
  return {
    maxWidth:
      width > 0 ? Math.round(width) : Math.round((finalHeight * 16) / 9),
    maxHeight: finalHeight,
    maxFps: fps > 0 ? Math.round(fps) : DEFAULT_CAMERA_QUALITY.fps,
  };
}

export function cameraConstraints(
  deviceId: string,
  quality: CameraQuality,
): MediaTrackConstraints {
  const constraints: MediaTrackConstraints = {
    width: { ideal: Math.round((quality.height * 16) / 9) },
    height: { ideal: quality.height },
    frameRate: { ideal: quality.fps, max: quality.fps },
  };
  if (deviceId) constraints.deviceId = { ideal: deviceId };
  return constraints;
}

function qualityConstraints(
  quality: CameraQuality,
): MediaTrackConstraints {
  return {
    width: { ideal: Math.round((quality.height * 16) / 9) },
    height: { ideal: quality.height },
    frameRate: { ideal: quality.fps, max: quality.fps },
  };
}

export function createCameraActions(dependencies: {
  notify: (message: string) => void;
  announcePresence: () => void;
  updateTracks: () => Promise<void>;
}) {
  let starting = false;
  let switching = false;

  function warnFailure(cause: unknown): void {
    const failure = cause as Error & { name?: string };
    console.warn("camera:", cause);
    if (!navigator.mediaDevices?.getUserMedia) {
      dependencies.notify(i18n.t("runtime.cameraUnsupported"));
      return;
    }
    if (
      (typeof window !== "undefined" && window.isSecureContext === false) ||
      failure?.name === "SecurityError"
    ) {
      dependencies.notify(i18n.t("runtime.cameraUnsupported"));
      return;
    }
    const reason = failure?.message ?? failure?.name ?? "";
    if (failure?.name === "NotAllowedError") {
      dependencies.notify(i18n.t("runtime.cameraDenied"));
      return;
    }
    if (
      failure?.name === "NotFoundError" ||
      failure?.name === "DevicesNotFoundError"
    ) {
      dependencies.notify(i18n.t("runtime.cameraNotFound"));
      return;
    }
    if (failure?.name === "NotReadableError") {
      dependencies.notify(i18n.t("runtime.cameraBusy"));
      return;
    }
    dependencies.notify(i18n.t("runtime.cameraFailed", { motivo: reason }));
  }

  /**
   * Lists the real cameras. Before the permission exists the names come hidden;
   * after the first capture they are complete.
   */
  async function listDevices(): Promise<void> {
    const media = navigator.mediaDevices;
    if (!media?.enumerateDevices) return;
    try {
      const devices = await media.enumerateDevices();
      useCamera.getState().setDevices(
        devices
          .filter((device) => device.kind === "videoinput")
          .map((device, index) => ({
            id: device.deviceId,
            name:
              device.label ||
              i18n.t("call.camera.deviceFallback", { numero: index + 1 }),
          })),
      );
    } catch {
      // Without the list, the system default keeps working.
    }
  }

  /**
   * Adopts the new stream before stopping the old one: the `ended` listener of
   * the old track must not turn the camera off in the middle of the exchange.
   */
  function adopt(stream: MediaStream): void {
    const previous = cameraState.stream;
    cameraState.stream = stream;
    const track = stream.getVideoTracks()[0];
    track?.addEventListener("ended", () => {
      if (cameraState.stream === stream) void stopCamera();
    });
    useCamera.getState().setLocal(stream);
    previous?.getTracks().forEach((item) => item.stop());
  }

  async function capture(
    deviceId: string,
    quality: CameraQuality,
  ): Promise<MediaStream> {
    return navigator.mediaDevices.getUserMedia({
      video: cameraConstraints(deviceId, quality),
      audio: false,
    });
  }

  async function applyQualityToTrack(
    track: MediaStreamTrack,
    quality: CameraQuality,
  ): Promise<void> {
    await track.applyConstraints(qualityConstraints(quality));
  }

  async function stopCamera(): Promise<void> {
    const current = cameraState.stream;
    cameraState.stream = null;
    current?.getTracks().forEach((track) => track.stop());
    useCamera.getState().setLocal(null);
    useCamera.getState().setCapabilities(null);
    await dependencies.updateTracks();
    dependencies.announcePresence();
  }

  async function toggleCamera(): Promise<void> {
    if (cameraState.stream) {
      await stopCamera();
      return;
    }
    if (starting) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      dependencies.notify(i18n.t("runtime.cameraUnsupported"));
      return;
    }
    starting = true;
    try {
      const { deviceId, quality } = useCamera.getState();
      const stream = await capture(deviceId, quality);
      const track = stream.getVideoTracks()[0];
      if (track) {
        const capabilities = capabilitiesFromTrack(track);
        const adjusted = fitQualityToCapabilities(quality, capabilities);
        if (
          adjusted.height !== quality.height ||
          adjusted.fps !== quality.fps
        ) {
          try {
            await applyQualityToTrack(track, adjusted);
          } catch {
            // The camera accepted the capture without the exact resolution.
          }
        }
        useCamera.getState().setCapabilities(capabilities);
        useCamera.getState().setQuality(adjusted);
      }
      adopt(stream);
      await dependencies.updateTracks();
      dependencies.announcePresence();
      await listDevices();
    } catch (cause) {
      warnFailure(cause);
    } finally {
      starting = false;
    }
  }

  /** Switches the camera. With the camera off, only the choice is remembered. */
  async function selectDevice(deviceId: string): Promise<void> {
    if (!cameraState.stream) {
      useCamera.getState().setDevice(deviceId);
      return;
    }
    if (switching) return;
    switching = true;
    try {
      const quality = useCamera.getState().quality;
      const stream = await capture(deviceId, quality);
      const track = stream.getVideoTracks()[0];
      if (track) {
        const capabilities = capabilitiesFromTrack(track);
        const adjusted = fitQualityToCapabilities(quality, capabilities);
        if (
          adjusted.height !== quality.height ||
          adjusted.fps !== quality.fps
        )
          await applyQualityToTrack(track, adjusted).catch(() => undefined);
        useCamera.getState().setCapabilities(capabilities);
        useCamera.getState().setQuality(adjusted);
      }
      adopt(stream);
      useCamera.getState().setDevice(deviceId);
      await dependencies.updateTracks();
      await listDevices();
    } catch (cause) {
      // The old camera keeps running: the choice is not worth losing the video.
      warnFailure(cause);
    } finally {
      switching = false;
    }
  }

  /** Changes resolution/fps on the running track, without blinking the card. */
  async function selectQuality(quality: CameraQuality): Promise<void> {
    const stream = cameraState.stream;
    if (!stream) {
      useCamera.getState().setQuality(quality);
      return;
    }
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    try {
      await applyQualityToTrack(track, quality);
      useCamera.getState().setQuality(quality);
      await dependencies.updateTracks();
    } catch (cause) {
      warnFailure(cause);
    }
  }

  return {
    toggleCamera,
    stopCamera,
    listDevices,
    selectDevice,
    selectQuality,
    myCameraStream: () => cameraState.stream,
  };
}
