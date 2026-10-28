import { i18n } from "@/i18n";
import { useTransmissao } from "@/stores/transmissao";
import {
  temCanalDeTransmissao,
  obterContexto,
} from "../audio/grafo";
import {
  cancelamentoAtivo,
  encerrarProtecao,
  iniciarCancelamento,
  iniciarPortao,
  relatorioDoCancelador,
} from "../audio/protecao";
import { obterPonte, noWindows } from "../desktop/ponte";
import { GerenciadorDePares } from "../webrtc/pares";
import { restricoesDeVideo } from "../webrtc/qualidade";

type Ponte = NonNullable<ReturnType<typeof obterPonte>>;

export const estadoDaTransmissao: {
  telaStream: MediaStream | null;
  som: MediaStream | null;
  somBruto: MediaStream | null;
  pararCapturaProcessLoopback: (() => void) | null;
  /**
 * Indicates whether the loopback already deletes the audio from the application itself.
 */
  capturaExcluiProprio: boolean;
} = {
  telaStream: null,
  som: null,
  somBruto: null,
  pararCapturaProcessLoopback: null,
  capturaExcluiProprio: false,
};

export function deveIgnorarSomProprio({
  capturaExcluiProprio,
}: {
  capturaExcluiProprio: boolean;
}): boolean {
  return !capturaExcluiProprio;
}

export function criarAcoesDeTransmissao(dependencias: {
  avisar: (mensagem: string) => void;
  anunciarPresenca: () => void;
  som: (evento: "tela") => void;
  atualizarTracks: () => Promise<void>;
  obterPares: () => GerenciadorDePares;
}): {
  abrirSeletorDeTela: () => Promise<boolean>;
  iniciarTransmissao: () => Promise<void>;
  pararTransmissao: () => Promise<void>;
  fluxoDaTransmissaoDe: (peerId: string) => MediaStream | undefined;
  estadoDaProtecao: () => {
    cancelador: ReturnType<typeof relatorioDoCancelador>;
    cancelamentoAtivo: boolean;
  };
  temSomDaTransmissao: typeof temCanalDeTransmissao;
  fluxoDaMinhaTela: () => MediaStream | null;
} {
  let rotulosLiberados = false;

  async function criarFluxoProcessLoopback(
    ponte: Ponte,
  ): Promise<MediaStream | null> {
    const contexto = obterContexto();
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
    } catch (erro) {
      console.warn("Captura WASAPI por processo indisponível:", erro);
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

  /** Aguarda a source virtual aparecer na lista de dispositivos do Chromium. */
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
            console.warn("Falha ao capturar o áudio do sistema:", error);
            return null;
          });
      if (entradas.some((d) => !d.label)) await desbloquearRotulos();
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return null;
  }

  async function abrirSeletorDeTela(): Promise<boolean> {
    const ponte = obterPonte();
    if (!ponte) return true; // O navegador abre o seletor nativo.
    const [fontes, saidas] = await Promise.all([
      ponte.listSources(),
      ponte.listAudioOutputs(),
    ]);
    if (!fontes.sources?.length) {
      dependencias.avisar(i18n.t("runtime.listScreensFailed"));
      return false;
    }
    useTransmissao.getState().abrirSeletor({
      fontes: fontes.sources,
      saidas: saidas.outputs ?? [],
      audioDisponivel: Boolean(saidas.available),
      audioExcluiProprio: Boolean(saidas.excludesSelf),
      modoDeAudio: saidas.mode ?? "desconhecido",
    });
    return false;
  }

  async function iniciarTransmissao(): Promise<void> {
    const transmission = useTransmissao.getState();
    const ponte = obterPonte();
    let rotuloDoAudio: string | null = null;
    let fluxoProcessLoopback: MediaStream | null = null;
    let modoProcessLoopback = false;
    let modoLoopbackComCancelamento = false;
    let erroDoAudioSistema: string | null = null;
    estadoDaTransmissao.capturaExcluiProprio = false;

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
          () => rejeitar(new Error("a captura de tela não respondeu")),
          20_000,
        ),
      );
      estadoDaTransmissao.telaStream = await Promise.race([
        limite,
        navigator.mediaDevices.getDisplayMedia({
          video: ponte
            ? restricoesDeVideo(transmission.qualidade)
            : {
                ...restricoesDeVideo(transmission.qualidade),
                displaySurface: "monitor",
              },
          // Windows captures the loopback along with the video; on Linux, the source is separate.
          audio: ponte
            ? noWindows() && transmission.comAudio && modoLoopbackComCancelamento
            : ({ systemAudio: "include" } as MediaTrackConstraints),
        } as DisplayMediaStreamOptions),
      ]);
    } catch (erro) {
      estadoDaTransmissao.pararCapturaProcessLoopback?.();
      estadoDaTransmissao.pararCapturaProcessLoopback = null;
      if (ponte) await ponte.releaseCapture();
      const failure = erro as Error & { name?: string };
      console.error("Falha ao iniciar o compartilhamento:", failure);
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
        void pararTransmissao();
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
          : iniciarPortao(cancelado ?? estadoDaTransmissao.som);
    }

    useTransmissao.getState().definirCompartilhando(true);
    dependencias.som("tela");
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

  async function pararTransmissao(): Promise<void> {
    estadoDaTransmissao.pararCapturaProcessLoopback?.();
    estadoDaTransmissao.pararCapturaProcessLoopback = null;
    estadoDaTransmissao.telaStream
      ?.getTracks()
      .forEach((track) => track.stop());
    estadoDaTransmissao.som?.getTracks().forEach((track) => track.stop());
    estadoDaTransmissao.somBruto
      ?.getTracks()
      .forEach((track) => track.stop());
    encerrarProtecao();
    estadoDaTransmissao.telaStream = null;
    estadoDaTransmissao.som = null;
    estadoDaTransmissao.somBruto = null;
    estadoDaTransmissao.capturaExcluiProprio = false;
    await obterPonte()?.releaseCapture();
    useTransmissao.getState().definirCompartilhando(false);
    await dependencias.atualizarTracks();
    dependencias.anunciarPresenca();
  }

  return {
    abrirSeletorDeTela,
    iniciarTransmissao,
    pararTransmissao,
    fluxoDaTransmissaoDe: (peerId) =>
      dependencias.obterPares().obter(peerId)?.fluxoRemoto,
    estadoDaProtecao: () => ({
      cancelador: relatorioDoCancelador(),
      cancelamentoAtivo: cancelamentoAtivo(),
    }),
    temSomDaTransmissao: temCanalDeTransmissao,
    fluxoDaMinhaTela: () => estadoDaTransmissao.telaStream,
  };
}
