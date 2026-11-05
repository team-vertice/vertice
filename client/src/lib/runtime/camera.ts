// Local camera: capture the default camera, keep the stream for the peer
// connections and announce presence. Audio stays in the microphone path.
import { i18n } from "@/i18n";
import { useCamera } from "@/stores/camera";
import {
  QUALIDADE_PADRAO,
  ajustarQualidadeAoCaps,
  type CameraCapabilities,
  type CameraQuality,
} from "@/lib/webrtc/camera-quality";

export const estadoDaCamera: { stream: MediaStream | null } = {
  stream: null,
};

/** Reads what the device can deliver; older browsers fall back to the settings. */
export function capacidadesDaTrack(track: MediaStreamTrack): CameraCapabilities {
  let capabilities: MediaTrackCapabilities | undefined;
  try {
    capabilities = track.getCapabilities?.();
  } catch {
    capabilities = undefined;
  }
  const settings = track.getSettings?.() ?? {};
  const altura = Number(capabilities?.height?.max ?? settings.height ?? 0);
  const largura = Number(capabilities?.width?.max ?? settings.width ?? 0);
  const fps = Number(capabilities?.frameRate?.max ?? settings.frameRate ?? 0);
  const alturaFinal = altura > 0 ? Math.round(altura) : QUALIDADE_PADRAO.altura;
  return {
    larguraMax:
      largura > 0 ? Math.round(largura) : Math.round((alturaFinal * 16) / 9),
    alturaMax: alturaFinal,
    fpsMax: fps > 0 ? Math.round(fps) : QUALIDADE_PADRAO.fps,
  };
}

export function restricoesDaCamera(
  dispositivoId: string,
  qualidade: CameraQuality,
): MediaTrackConstraints {
  const restricoes: MediaTrackConstraints = {
    width: { ideal: Math.round((qualidade.altura * 16) / 9) },
    height: { ideal: qualidade.altura },
    frameRate: { ideal: qualidade.fps, max: qualidade.fps },
  };
  if (dispositivoId) restricoes.deviceId = { ideal: dispositivoId };
  return restricoes;
}

function restricoesDeQualidade(
  qualidade: CameraQuality,
): MediaTrackConstraints {
  return {
    width: { ideal: Math.round((qualidade.altura * 16) / 9) },
    height: { ideal: qualidade.altura },
    frameRate: { ideal: qualidade.fps, max: qualidade.fps },
  };
}

export function createCameraActions(dependencias: {
  avisar: (mensagem: string) => void;
  anunciarPresenca: () => void;
  atualizarTracks: () => Promise<void>;
}) {
  let ligando = false;
  let trocando = false;

  function avisarFalha(cause: unknown): void {
    const failure = cause as Error & { name?: string };
    console.warn("camera:", cause);
    if (!navigator.mediaDevices?.getUserMedia) {
      dependencias.avisar(i18n.t("runtime.cameraUnsupported"));
      return;
    }
    if (
      (typeof window !== "undefined" && window.isSecureContext === false) ||
      failure?.name === "SecurityError"
    ) {
      dependencias.avisar(i18n.t("runtime.cameraUnsupported"));
      return;
    }
    const motivo = failure?.message ?? failure?.name ?? "";
    if (failure?.name === "NotAllowedError") {
      dependencias.avisar(i18n.t("runtime.cameraDenied"));
      return;
    }
    if (
      failure?.name === "NotFoundError" ||
      failure?.name === "DevicesNotFoundError"
    ) {
      dependencias.avisar(i18n.t("runtime.cameraNotFound"));
      return;
    }
    if (failure?.name === "NotReadableError") {
      dependencias.avisar(i18n.t("runtime.cameraBusy"));
      return;
    }
    dependencias.avisar(i18n.t("runtime.cameraFailed", { motivo }));
  }

  /**
   * Lists the real cameras. Before the permission exists the names come hidden;
   * after the first capture they are complete.
   */
  async function listarDispositivos(): Promise<void> {
    const midia = navigator.mediaDevices;
    if (!midia?.enumerateDevices) return;
    try {
      const aparelhos = await midia.enumerateDevices();
      useCamera.getState().definirDispositivos(
        aparelhos
          .filter((aparelho) => aparelho.kind === "videoinput")
          .map((aparelho, indice) => ({
            id: aparelho.deviceId,
            nome:
              aparelho.label ||
              i18n.t("call.camera.deviceFallback", { numero: indice + 1 }),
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
  function adotar(stream: MediaStream): void {
    const anterior = estadoDaCamera.stream;
    estadoDaCamera.stream = stream;
    const track = stream.getVideoTracks()[0];
    track?.addEventListener("ended", () => {
      if (estadoDaCamera.stream === stream) void pararCamera();
    });
    useCamera.getState().definirLocal(stream);
    anterior?.getTracks().forEach((item) => item.stop());
  }

  async function capturar(
    dispositivoId: string,
    qualidade: CameraQuality,
  ): Promise<MediaStream> {
    return navigator.mediaDevices.getUserMedia({
      video: restricoesDaCamera(dispositivoId, qualidade),
      audio: false,
    });
  }

  async function aplicarQualidadeNaTrack(
    track: MediaStreamTrack,
    qualidade: CameraQuality,
  ): Promise<void> {
    await track.applyConstraints(restricoesDeQualidade(qualidade));
  }

  async function pararCamera(): Promise<void> {
    const atual = estadoDaCamera.stream;
    estadoDaCamera.stream = null;
    atual?.getTracks().forEach((track) => track.stop());
    useCamera.getState().definirLocal(null);
    useCamera.getState().definirCapacidades(null);
    await dependencias.atualizarTracks();
    dependencias.anunciarPresenca();
  }

  async function alternarCamera(): Promise<void> {
    if (estadoDaCamera.stream) {
      await pararCamera();
      return;
    }
    if (ligando) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      dependencias.avisar(i18n.t("runtime.cameraUnsupported"));
      return;
    }
    ligando = true;
    try {
      const { dispositivoId, qualidade } = useCamera.getState();
      const stream = await capturar(dispositivoId, qualidade);
      const track = stream.getVideoTracks()[0];
      if (track) {
        const capacidades = capacidadesDaTrack(track);
        const ajustada = ajustarQualidadeAoCaps(qualidade, capacidades);
        if (
          ajustada.altura !== qualidade.altura ||
          ajustada.fps !== qualidade.fps
        ) {
          try {
            await aplicarQualidadeNaTrack(track, ajustada);
          } catch {
            // The camera accepted the capture without the exact resolution.
          }
        }
        useCamera.getState().definirCapacidades(capacidades);
        useCamera.getState().definirQualidade(ajustada);
      }
      adotar(stream);
      await dependencias.atualizarTracks();
      dependencias.anunciarPresenca();
      await listarDispositivos();
    } catch (cause) {
      avisarFalha(cause);
    } finally {
      ligando = false;
    }
  }

  /** Switches the camera. With the camera off, only the choice is remembered. */
  async function escolherDispositivo(dispositivoId: string): Promise<void> {
    if (!estadoDaCamera.stream) {
      useCamera.getState().definirDispositivo(dispositivoId);
      return;
    }
    if (trocando) return;
    trocando = true;
    try {
      const qualidade = useCamera.getState().qualidade;
      const stream = await capturar(dispositivoId, qualidade);
      const track = stream.getVideoTracks()[0];
      if (track) {
        const capacidades = capacidadesDaTrack(track);
        const ajustada = ajustarQualidadeAoCaps(qualidade, capacidades);
        if (
          ajustada.altura !== qualidade.altura ||
          ajustada.fps !== qualidade.fps
        )
          await aplicarQualidadeNaTrack(track, ajustada).catch(() => undefined);
        useCamera.getState().definirCapacidades(capacidades);
        useCamera.getState().definirQualidade(ajustada);
      }
      adotar(stream);
      useCamera.getState().definirDispositivo(dispositivoId);
      await dependencias.atualizarTracks();
      await listarDispositivos();
    } catch (cause) {
      // The old camera keeps running: the choice is not worth losing the video.
      avisarFalha(cause);
    } finally {
      trocando = false;
    }
  }

  /** Changes resolution/fps on the running track, without blinking the card. */
  async function escolherQualidade(qualidade: CameraQuality): Promise<void> {
    const stream = estadoDaCamera.stream;
    if (!stream) {
      useCamera.getState().definirQualidade(qualidade);
      return;
    }
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    try {
      await aplicarQualidadeNaTrack(track, qualidade);
      useCamera.getState().definirQualidade(qualidade);
      await dependencias.atualizarTracks();
    } catch (cause) {
      avisarFalha(cause);
    }
  }

  return {
    alternarCamera,
    pararCamera,
    listarDispositivos,
    escolherDispositivo,
    escolherQualidade,
    fluxoDaMinhaCamera: () => estadoDaCamera.stream,
  };
}
