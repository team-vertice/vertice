import { i18n } from "@/i18n";
import { useStreaming } from "@/stores/streaming";
import {
  hasStreamChannel,
  getContext,
} from "../audio/graph";
import {
  cancellationActive,
  closeProtection,
  startCancellation,
  startGate,
  cancellerReport,
} from "../audio/protection";
import { getDesktopBridge, noWindows } from "../desktop/bridge";
import { PeerManager } from "../webrtc/peers";
import { videoConstraints } from "../webrtc/quality";
import {
  nativeScreenCaptureAvailable,
  startNativeScreenCapture,
} from "../native/screen-capture";

type Bridge = NonNullable<ReturnType<typeof getDesktopBridge>>;

export const streamingState: {
  screenStream: MediaStream | null;
  sound: MediaStream | null;
  rawSound: MediaStream | null;
  stopProcessLoopbackCapture: (() => void) | null;
  stopNativeCapture: (() => void) | null;
  /**
 * Indicates whether the loopback already deletes the audio from the application itself.
 */
  captureExcludesSelf: boolean;
} = {
  screenStream: null,
  sound: null,
  rawSound: null,
  stopProcessLoopbackCapture: null,
  stopNativeCapture: null,
  captureExcludesSelf: false,
};

export function shouldIgnoreOwnSound({
  captureExcludesSelf,
}: {
  captureExcludesSelf: boolean;
}): boolean {
  return !captureExcludesSelf;
}

export function createStreamingActions(dependencies: {
  notify: (message: string) => void;
  announcePresence: () => void;
  sound: (event: "screen") => void;
  updateTracks: () => Promise<void>;
  getPeers: () => PeerManager;
}): {
  openScreenSelector: () => Promise<boolean>;
  startStreaming: () => Promise<void>;
  stopStreaming: () => Promise<void>;
  streamOf: (peerId: string) => MediaStream | undefined;
  protectionState: () => {
    canceller: ReturnType<typeof cancellerReport>;
    cancellationActive: boolean;
  };
  hasStreamSound: typeof hasStreamChannel;
  myScreenStream: () => MediaStream | null;
} {
  let labelsUnlocked = false;

  async function createProcessLoopbackStream(
    bridge: Bridge,
  ): Promise<MediaStream | null> {
    const context = getContext();
    if (!context?.audioWorklet || !bridge.onProcessLoopbackFrame) return null;

    try {
      await context.audioWorklet.addModule("process-loopback.js");
      const node = new AudioWorkletNode(context, "process-loopback", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      const destination = context.createMediaStreamDestination();
      const removeListener = bridge.onProcessLoopbackFrame((pcm) => {
        const copy = new Uint8Array(pcm);
        node.port.postMessage(copy, [copy.buffer]);
      });
      if (!removeListener) {
        node.disconnect();
        return null;
      }
      node.connect(destination);
      streamingState.stopProcessLoopbackCapture = () => {
        removeListener();
        node.disconnect();
      };
      return destination.stream;
    } catch (cause) {
      console.warn("WASAPI process capture unavailable:", cause);
      return null;
    }
  }

  async function unlockLabels(): Promise<void> {
    if (labelsUnlocked) return;
    labelsUnlocked = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch {
      // Without permission, we proceed without device labels.
    }
  }

  /** Waits for the virtual source to appear in Chromium's device list. */
  async function captureSystemSound(
    label: string,
  ): Promise<MediaStream | null> {
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter((d) => d.kind === "audioinput");
      const found = inputs.find((d) => d.label === label);
      if (found)
        return navigator.mediaDevices
          .getUserMedia({
            audio: {
              deviceId: { exact: found.deviceId },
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
      if (inputs.some((d) => !d.label)) await unlockLabels();
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return null;
  }

  async function openScreenSelector(): Promise<boolean> {
    const bridge = getDesktopBridge();
    if (!bridge) return true; // The browser opens the native selector.
    const [sources, outputs] = await Promise.all([
      bridge.listSources(),
      bridge.listAudioOutputs(),
    ]);
    if (!sources.sources?.length) {
      dependencies.notify(i18n.t("runtime.listScreensFailed"));
      return false;
    }
    useStreaming.getState().openSelector({
      sources: sources.sources,
      outputs: outputs.outputs ?? [],
      audioAvailable: Boolean(outputs.available),
      audioExcludesSelf: Boolean(outputs.excludesSelf),
      audioMode: outputs.mode ?? "unknown",
    });
    return false;
  }

  async function startStreaming(): Promise<void> {
    const transmission = useStreaming.getState();
    const bridge = getDesktopBridge();
    let audioLabel: string | null = null;
    let processLoopbackStream: MediaStream | null = null;
    let processLoopbackMode = false;
    let loopbackWithCancellation = false;
    let systemAudioError: string | null = null;
    streamingState.captureExcludesSelf = false;

    // Android has no getDisplayMedia in the WebView. The native plugin captures
    // frames and the canvas stream below feeds the normal WebRTC screen channel.
    if (nativeScreenCaptureAvailable()) {
      try {
        const nativeCapture = await startNativeScreenCapture(() => {
          void stopStreaming();
        });
        if (!nativeCapture) {
          dependencies.notify(i18n.t("runtime.shareCancelled"));
          return;
        }
        streamingState.screenStream = nativeCapture.stream;
        streamingState.stopNativeCapture = () => {
          void nativeCapture.stop();
        };
        streamingState.sound = null;
        streamingState.rawSound = null;
        streamingState.captureExcludesSelf = false;
        useStreaming.getState().setSharing(true);
        dependencies.sound("screen");
        await dependencies.updateTracks();
        dependencies.announcePresence();
        dependencies.notify(i18n.t("runtime.sharedNoSystemAudio"));
        return;
      } catch (cause) {
        const failure = cause as Error & { name?: string };
        console.error("Failed to start Android screen capture:", failure);
        dependencies.notify(
          failure.name === "NotAllowedError"
            ? i18n.t("runtime.shareCancelled")
            : i18n.t("runtime.captureFailed", {
                motivo: failure.message ?? failure.name,
              }),
        );
        return;
      }
    }

    if (bridge) {
      if (noWindows() && transmission.withAudio)
        processLoopbackStream = await createProcessLoopbackStream(bridge);
      const preparation = await bridge.prepareCapture({
        sourceId: transmission.selectedSource ?? "",
        withSystemAudio: transmission.withAudio,
        outputId: transmission.withAudio ? transmission.selectedOutput : null,
      });
      systemAudioError = preparation.error ?? null;
      audioLabel = preparation.audioLabel ?? null;
      streamingState.captureExcludesSelf = Boolean(preparation.excludesSelf);
      processLoopbackMode =
        preparation.mode === "process-loopback" && Boolean(processLoopbackStream);
      loopbackWithCancellation = preparation.mode === "loopback-cancel";
      if (preparation.mode === "process-loopback" && !processLoopbackStream) {
        systemAudioError = i18n.t("runtime.wasapiNoAudio");
        await bridge.releaseCapture();
      }
      if (!processLoopbackMode) {
        streamingState.stopProcessLoopbackCapture?.();
        streamingState.stopProcessLoopbackCapture = null;
        processLoopbackStream = null;
      }
      if (
        noWindows() &&
        transmission.withAudio &&
        !processLoopbackMode &&
        !loopbackWithCancellation
      )
        systemAudioError ??= i18n.t("runtime.nativeExclusionUnavailable");
    }

    try {
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("screen capture did not respond")),
          20_000,
        ),
      );
      streamingState.screenStream = await Promise.race([
        timeout,
        navigator.mediaDevices.getDisplayMedia({
          video: bridge
            ? videoConstraints(transmission.quality)
            : {
                ...videoConstraints(transmission.quality),
                displaySurface: "monitor",
              },
          // Windows captures the loopback along with the video; on Linux, the source is separate.
          audio: bridge
            ? noWindows() && transmission.withAudio && loopbackWithCancellation
            : ({ systemAudio: "include" } as MediaTrackConstraints),
        } as DisplayMediaStreamOptions),
      ]);
    } catch (cause) {
      streamingState.stopProcessLoopbackCapture?.();
      streamingState.stopProcessLoopbackCapture = null;
      if (bridge) await bridge.releaseCapture();
      const failure = cause as Error & { name?: string };
      console.error("Failed to start sharing:", failure);
      dependencies.notify(
        failure.name === "NotAllowedError"
          ? i18n.t("runtime.shareCancelled")
          : i18n.t("runtime.captureFailed", {
              motivo: failure.message ?? failure.name,
            }),
      );
      return;
    }

    streamingState.screenStream
      .getVideoTracks()[0]
      ?.addEventListener("ended", () => {
        void stopStreaming();
      });

    const embedded = streamingState.screenStream.getAudioTracks();
    if (processLoopbackMode) streamingState.sound = processLoopbackStream;
    else if (embedded.length)
      streamingState.sound = new MediaStream(embedded);
    else if (audioLabel)
      streamingState.sound = await captureSystemSound(audioLabel);
    else streamingState.sound = null;

    if (
      noWindows() &&
      streamingState.sound &&
      !streamingState.captureExcludesSelf &&
      !loopbackWithCancellation
    ) {
      streamingState.sound.getTracks().forEach((track) => track.stop());
      streamingState.sound = null;
      systemAudioError ??= i18n.t("runtime.wasapiNotConfirmed");
    }

    if (
      streamingState.sound &&
      shouldIgnoreOwnSound({
        captureExcludesSelf: streamingState.captureExcludesSelf,
      })
    ) {
      streamingState.rawSound = streamingState.sound;
      // mix-minus removes app audio without lowering other system sounds.
      const cancelled = await startCancellation(streamingState.sound);
      // The gate is for captures without native exclusion of the audio itself.
      streamingState.sound =
        noWindows() || streamingState.captureExcludesSelf
          ? (cancelled ?? streamingState.sound)
          : startGate(cancelled ?? streamingState.sound);
    }

    useStreaming.getState().setSharing(true);
    dependencies.sound("screen");
    await dependencies.updateTracks();
    dependencies.announcePresence();

    if (!transmission.withAudio)
      dependencies.notify(i18n.t("runtime.sharedNoSystemAudio"));
    else if (streamingState.sound?.getAudioTracks().length)
      dependencies.notify(
        i18n.t(
          loopbackWithCancellation
            ? "runtime.wasapiUnavailable"
            : noWindows() || streamingState.captureExcludesSelf
              ? "runtime.sharedWithAudioNoCall"
              : "runtime.sharedWithAudioCut",
        ),
      );
    else
      dependencies.notify(
        systemAudioError ?? i18n.t("runtime.sharedNoAudioFound"),
      );
  }

  async function stopStreaming(): Promise<void> {
    streamingState.stopProcessLoopbackCapture?.();
    streamingState.stopProcessLoopbackCapture = null;
    const stopNative = streamingState.stopNativeCapture;
    streamingState.stopNativeCapture = null;
    await stopNative?.();
    streamingState.screenStream
      ?.getTracks()
      .forEach((track) => track.stop());
    streamingState.sound?.getTracks().forEach((track) => track.stop());
    streamingState.rawSound
      ?.getTracks()
      .forEach((track) => track.stop());
    closeProtection();
    streamingState.screenStream = null;
    streamingState.sound = null;
    streamingState.rawSound = null;
    streamingState.captureExcludesSelf = false;
    await getDesktopBridge()?.releaseCapture();
    useStreaming.getState().setSharing(false);
    await dependencies.updateTracks();
    dependencies.announcePresence();
  }

  return {
    openScreenSelector,
    startStreaming,
    stopStreaming,
    streamOf: (peerId) =>
      dependencies.getPeers().get(peerId)?.screenStream,
    protectionState: () => ({
      canceller: cancellerReport(),
      cancellationActive: cancellationActive(),
    }),
    hasStreamSound: hasStreamChannel,
    myScreenStream: () => streamingState.screenStream,
  };
}
