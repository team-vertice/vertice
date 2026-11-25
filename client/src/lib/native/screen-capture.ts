import { isAndroidNativeApp } from "./background";

interface ScreenCaptureStart {
  active?: boolean;
  cancelled?: boolean;
  width?: number;
  height?: number;
  fps?: number;
}

interface PluginListenerHandle {
  remove: () => Promise<void>;
}

interface ScreenCapturePlugin {
  start(): Promise<ScreenCaptureStart>;
  stop(): Promise<{ active?: boolean }>;
  addListener(
    event: "frame" | "stopped",
    listener: (data: Record<string, unknown>) => void,
  ): Promise<PluginListenerHandle>;
}

const plugin = (): ScreenCapturePlugin | undefined =>
  (
    globalThis as unknown as {
      Capacitor?: { Plugins?: Record<string, unknown> };
    }
  ).Capacitor?.Plugins?.ScreenCapture as ScreenCapturePlugin | undefined;

export interface CapturaNativaDeTela {
  stream: MediaStream;
  parar: () => Promise<void>;
}

/**
 * Android's WebView has no getDisplayMedia. The native plugin captures the
 * screen, sends JPEG frames, and this side turns them into a normal
 * canvas-captured MediaStreamTrack for the existing WebRTC path.
 */
export async function iniciarCapturaDeTelaNativa(
  aoSerParadaPeloSistema: () => void,
): Promise<CapturaNativaDeTela | null> {
  if (!isAndroidNativeApp()) return null;
  const native = plugin();
  if (!native) throw new Error("ScreenCapture plugin is not available");

  const started = await native.start();
  if (!started.active) return null;

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Number(started.width) || 1280);
  canvas.height = Math.max(2, Number(started.height) || 720);
  const context = canvas.getContext("2d");
  if (!context) {
    try {
      await native.stop();
    } catch (error) {
      console.warn("ScreenCapture.stop:", error);
    }
    throw new Error("2D canvas is not available");
  }

  const stream = canvas.captureStream(
    Math.max(5, Number(started.fps) || 12),
  );
  const track = stream.getVideoTracks()[0];
  if (track) track.contentHint = "detail";

  let frameHandle: PluginListenerHandle | null = null;
  let stoppedHandle: PluginListenerHandle | null = null;
  let encerrando = false;
  let decodificando = false;
  const image = new Image();

  const removerOuvintes = async () => {
    const handles = [frameHandle, stoppedHandle];
    frameHandle = null;
    stoppedHandle = null;
    await Promise.all(
      handles.map((handle) => handle?.remove().catch(() => undefined)),
    );
  };

  const parar = async (): Promise<void> => {
    if (encerrando) return;
    encerrando = true;
    await removerOuvintes();
    stream.getTracks().forEach((item) => item.stop());
    try {
      await native.stop();
    } catch (error) {
      console.warn("ScreenCapture.stop:", error);
    }
  };

  image.addEventListener("load", () => {
    if (!encerrando) {
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    }
    decodificando = false;
  });
  image.addEventListener("error", () => {
    decodificando = false;
  });

  try {
    frameHandle = await native.addListener("frame", (frame) => {
      const base64 = typeof frame.data === "string" ? frame.data : "";
      if (!base64 || decodificando || encerrando) return;
      decodificando = true;
      image.src = `data:image/jpeg;base64,${base64}`;
    });
    stoppedHandle = await native.addListener("stopped", () => {
      if (encerrando) return;
      encerrando = true;
      void removerOuvintes();
      stream.getTracks().forEach((item) => item.stop());
      aoSerParadaPeloSistema();
    });
  } catch (error) {
    encerrando = true;
    await removerOuvintes();
    stream.getTracks().forEach((item) => item.stop());
    try {
      await native.stop();
    } catch (stopError) {
      console.warn("ScreenCapture.stop:", stopError);
    }
    throw error;
  }

  return { stream, parar };
}

export function capturaDeTelaNativaDisponivel(): boolean {
  return isAndroidNativeApp() && Boolean(plugin());
}
