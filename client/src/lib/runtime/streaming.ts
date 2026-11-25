import { i18n } from "@/i18n";
import { useStreaming } from "@/stores/streaming";
import {
  hasStreamChannel,
  getContext,
} from "../audio/graph";
import {
  cancellationActive,
  closeProtection,
  iniciarCancelamento,
  startGate,
  cancellerReport,
} from "../audio/protection";
import { getDesktopBridge, noWindows } from "../desktop/bridge";
import { PeerManager } from "../webrtc/peers";
import { videoConstraints } from "../webrtc/quality";
import {
  capturaDeTelaNativaDisponivel,
  iniciarCapturaDeTelaNativa,
} from "../native/screen-capture";

type Ponte = NonNullable<ReturnType<typeof getDesktopBridge>>;

export const estadoDaTransmissao: {
  telaStream: MediaStream | null;
  som: MediaStream | null;
  somBruto: MediaStream | null;
  pararCapturaProcessLoopback: (() => void) | null;
  pararCapturaNativa: (() => void) | null;
  /**
 * Indicates whether the loopback already deletes the audio from the application itself.
 */
  capturaExcluiProprio: boolean;
} = {
  telaStream: null,
  som: null,
  somBruto: null,
  pararCapturaProcessLoopback: null,
  pararCapturaNativa: null,
  capturaExcluiProprio: false,
};

export function deveIgnorarSomProprio({
  capturaExcluiProprio,
}: {
  capturaExcluiProprio: boolean;
}): boolean {
  return !capturaExcluiProprio;
}

export function createStreamingActions(dependencias: {
  avisar: (mensagem: string) => void;
  anunciarPresenca: () => void;
  som: (evento: "screen") => void;
  atualizarTracks: () => Promise<void>;
  obterPares: () => PeerManager;
}): {
  openScreenSelector: () => Promise<boolean>;
  startStreaming: () => Promise<void>;
  stopStreaming: () => Promise<void>;
  fluxoDaTransmissaoDe: (peerId: string) => MediaStream | undefined;
  estadoDaProtecao: () => {
    cancelador: ReturnType<typeof cancellerReport>;
    cancellationActive: boolean;
  };
  temSomDaTransmissao: typeof hasStreamChannel;
  fluxoDaMinhaTela: () => MediaStream | null;
} {
  let rotulosLiberados = false;

  async function criarFluxoProcessLoopback(
    ponte: Ponte,
  ): Promise<MediaStream | null> {
    const contexto = getContext();
    if (!contexto?.audioWorklet || !ponte.onProcessLoopbackFrame) return null;

    try {
      await contexto.audioWorklet.addModule("process-loopback.js");
      const no = new AudioWorkletNode(contexto, "process-loopback", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      const destination = contexto.createMediaStreamDestination();
      const removerOuvinte = ponte.onProcessLoopbackFrame((pcm) => {
        const copia = new Uint8Array(pcm);
        no.port.postMessage(copia, [copia.buffer]);
      });
      if (!removerOuvinte) {
        no.disconnect();
        return null;
      }
      no.connect(destination);
      estadoDaTransmissao.pararCapturaProcessLoopback = () => {
        removerOuvinte();
        no.disconnect();
      };
      return destination.stream;
    } catch (cause) {
      console.warn("WASAPI process capture unavailable:", cause);
      return null;
    }
  }

  async function desbloquearRotulos(): Promise<void> {
    if (rotulosLiberados) return;
    rotulosLiberados = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch {
      // Without permission, we proceed without device labels.
    }
  }

  /** Waits for the virtual source to appear in Chromium's device list. */
  async function capturarSomDoSistema(
    label: string,
  ): Promise<MediaStream | null> {
    for (let tentativa = 0; tentativa < 16; tentativa += 1) {
      const dispositivos = await navigator.mediaDevices.enumerateDevices();
      const entradas = dispositivos.filter((d) => d.kind === "audioinput");
      const achado = entradas.find((d) => d.label === label);
      if (achado)
        return navigator.mediaDevices
          .getUserMedia({
            audio: {
              deviceId: { exact: achado.deviceId },
              channelCount: 2,
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            },
          })
          .catch((error) => {
            console.warn("Failed to capture system audio:", error);
            return null;
          });
      if (entradas.some((d) => !d.label)) await desbloquearRotulos();
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return null;
  }

  async function openScreenSelector(): Promise<boolean> {
    const ponte = getDesktopBridge();
    if (!ponte) return true; // O navegador abre o seletor nativo.
    const [fontes, saidas] = await Promise.all([
      ponte.listSources(),
      ponte.listAudioOutputs(),
    ]);
    if (!fontes.sources?.length) {
      dependencias.avisar(i18n.t("runtime.listScreensFailed"));
      return false;
    }
    useStreaming.getState().abrirSeletor({
      fontes: fontes.sources,
      saidas: saidas.outputs ?? [],
      audioDisponivel: Boolean(saidas.available),
      audioExcluiProprio: Boolean(saidas.excludesSelf),
      modoDeAudio: saidas.mode ?? "desconhecido",
    });
    return false;
  }

  async function startStreaming(): Promise<void> {
    const transmission = useStreaming.getState();
    const ponte = getDesktopBridge();
    let rotuloDoAudio: string | null = null;
    let fluxoProcessLoopback: MediaStream | null = null;
    let modoProcessLoopback = false;
    let modoLoopbackComCancelamento = false;
    let erroDoAudioSistema: string | null = null;
    estadoDaTransmissao.capturaExcluiProprio = false;

    // Android has no getDisplayMedia in the WebView. The native plugin captures
    // frames and the canvas stream below feeds the normal WebRTC screen channel.
    if (capturaDeTelaNativaDisponivel()) {
      try {
        const captura = await iniciarCapturaDeTelaNativa(() => {
          void stopStreaming();
        });
        if (!captura) {
          dependencias.avisar(i18n.t("runtime.shareCancelled"));
          return;
        }
        estadoDaTransmissao.telaStream = captura.stream;
        estadoDaTransmissao.pararCapturaNativa = () => {
          void captura.parar();
        };
        estadoDaTransmissao.som = null;
        estadoDaTransmissao.somBruto = null;
        estadoDaTransmissao.capturaExcluiProprio = false;
        useStreaming.getState().definirCompartilhando(true);
        dependencias.som("screen");
        await dependencias.atualizarTracks();
        dependencias.anunciarPresenca();
        dependencias.avisar(i18n.t("runtime.sharedNoSystemAudio"));
        return;
      } catch (cause) {
        const failure = cause as Error & { name?: string };
        console.error("Failed to start Android screen capture:", failure);
        dependencias.avisar(
          failure.name === "NotAllowedError"
            ? i18n.t("runtime.shareCancelled")
            : i18n.t("runtime.captureFailed", {
                motivo: failure.message ?? failure.name,
              }),
        );
        return;
      }
    }

    if (ponte) {
      if (noWindows() && transmission.comAudio)
        fluxoProcessLoopback = await criarFluxoProcessLoopback(ponte);
      const preparo = await ponte.prepareCapture({
        sourceId: transmission.fonteEscolhida ?? "",
        withSystemAudio: transmission.comAudio,
        outputId: transmission.comAudio ? transmission.saidaEscolhida : null,
      });
      erroDoAudioSistema = preparo.error ?? null;
      rotuloDoAudio = preparo.audioLabel ?? null;
      estadoDaTransmissao.capturaExcluiProprio = Boolean(preparo.excludesSelf);
      modoProcessLoopback =
        preparo.mode === "process-loopback" && Boolean(fluxoProcessLoopback);
      modoLoopbackComCancelamento = preparo.mode === "loopback-cancel";
      if (preparo.mode === "process-loopback" && !fluxoProcessLoopback) {
        erroDoAudioSistema = i18n.t("runtime.wasapiNoAudio");
        await ponte.releaseCapture();
      }
      if (!modoProcessLoopback) {
        estadoDaTransmissao.pararCapturaProcessLoopback?.();
        estadoDaTransmissao.pararCapturaProcessLoopback = null;
        fluxoProcessLoopback = null;
      }
      if (
        noWindows() &&
        transmission.comAudio &&
        !modoProcessLoopback &&
        !modoLoopbackComCancelamento
      )
        erroDoAudioSistema ??= i18n.t("runtime.nativeExclusionUnavailable");
    }

    try {
      const limite = new Promise<never>((_, rejeitar) =>
        setTimeout(
          () => rejeitar(new Error("screen capture did not respond")),
          20_000,
        ),
      );
      estadoDaTransmissao.telaStream = await Promise.race([
        limite,
        navigator.mediaDevices.getDisplayMedia({
          video: ponte
            ? videoConstraints(transmission.qualidade)
            : {
                ...videoConstraints(transmission.qualidade),
                displaySurface: "monitor",
              },
          // Windows captures the loopback along with the video; on Linux, the source is separate.
          audio: ponte
            ? noWindows() && transmission.comAudio && modoLoopbackComCancelamento
            : ({ systemAudio: "include" } as MediaTrackConstraints),
        } as DisplayMediaStreamOptions),
      ]);
    } catch (cause) {
      estadoDaTransmissao.pararCapturaProcessLoopback?.();
      estadoDaTransmissao.pararCapturaProcessLoopback = null;
      if (ponte) await ponte.releaseCapture();
      const failure = cause as Error & { name?: string };
      console.error("Failed to start sharing:", failure);
      dependencias.avisar(
        failure.name === "NotAllowedError"
          ? i18n.t("runtime.shareCancelled")
          : i18n.t("runtime.captureFailed", {
              motivo: failure.message ?? failure.name,
            }),
      );
      return;
    }

    estadoDaTransmissao.telaStream
      .getVideoTracks()[0]
      ?.addEventListener("ended", () => {
        void stopStreaming();
      });

    const embutido = estadoDaTransmissao.telaStream.getAudioTracks();
    if (modoProcessLoopback) estadoDaTransmissao.som = fluxoProcessLoopback;
    else if (embutido.length)
      estadoDaTransmissao.som = new MediaStream(embutido);
    else if (rotuloDoAudio)
      estadoDaTransmissao.som = await capturarSomDoSistema(rotuloDoAudio);
    else estadoDaTransmissao.som = null;

    if (
      noWindows() &&
      estadoDaTransmissao.som &&
      !estadoDaTransmissao.capturaExcluiProprio &&
      !modoLoopbackComCancelamento
    ) {
      estadoDaTransmissao.som.getTracks().forEach((track) => track.stop());
      estadoDaTransmissao.som = null;
      erroDoAudioSistema ??= i18n.t("runtime.wasapiNotConfirmed");
    }

    if (
      estadoDaTransmissao.som &&
      deveIgnorarSomProprio({
        capturaExcluiProprio: estadoDaTransmissao.capturaExcluiProprio,
      })
    ) {
      estadoDaTransmissao.somBruto = estadoDaTransmissao.som;
      // mix-minus removes app audio without lowering other system sounds.
      const cancelado = await iniciarCancelamento(estadoDaTransmissao.som);
      // The gate is for captures without native exclusion of the audio itself.
      estadoDaTransmissao.som =
        noWindows() || estadoDaTransmissao.capturaExcluiProprio
          ? (cancelado ?? estadoDaTransmissao.som)
          : startGate(cancelado ?? estadoDaTransmissao.som);
    }

    useStreaming.getState().definirCompartilhando(true);
    dependencias.som("screen");
    await dependencias.atualizarTracks();
    dependencias.anunciarPresenca();

    if (!transmission.comAudio)
      dependencias.avisar(i18n.t("runtime.sharedNoSystemAudio"));
    else if (estadoDaTransmissao.som?.getAudioTracks().length)
      dependencias.avisar(
        i18n.t(
          modoLoopbackComCancelamento
            ? "runtime.wasapiUnavailable"
            : noWindows() || estadoDaTransmissao.capturaExcluiProprio
              ? "runtime.sharedWithAudioNoCall"
              : "runtime.sharedWithAudioCut",
        ),
      );
    else
      dependencias.avisar(
        erroDoAudioSistema ?? i18n.t("runtime.sharedNoAudioFound"),
      );
  }

  async function stopStreaming(): Promise<void> {
    estadoDaTransmissao.pararCapturaProcessLoopback?.();
    estadoDaTransmissao.pararCapturaProcessLoopback = null;
    const pararNativa = estadoDaTransmissao.pararCapturaNativa;
    estadoDaTransmissao.pararCapturaNativa = null;
    await pararNativa?.();
    estadoDaTransmissao.telaStream
      ?.getTracks()
      .forEach((track) => track.stop());
    estadoDaTransmissao.som?.getTracks().forEach((track) => track.stop());
    estadoDaTransmissao.somBruto
      ?.getTracks()
      .forEach((track) => track.stop());
    closeProtection();
    estadoDaTransmissao.telaStream = null;
    estadoDaTransmissao.som = null;
    estadoDaTransmissao.somBruto = null;
    estadoDaTransmissao.capturaExcluiProprio = false;
    await getDesktopBridge()?.releaseCapture();
    useStreaming.getState().definirCompartilhando(false);
    await dependencias.atualizarTracks();
    dependencias.anunciarPresenca();
  }

  return {
    openScreenSelector,
    startStreaming,
    stopStreaming,
    fluxoDaTransmissaoDe: (peerId) =>
      dependencias.obterPares().obter(peerId)?.fluxoTela,
    estadoDaProtecao: () => ({
      cancelador: cancellerReport(),
      cancellationActive: cancellationActive(),
    }),
    temSomDaTransmissao: hasStreamChannel,
    fluxoDaMinhaTela: () => estadoDaTransmissao.telaStream,
  };
}
