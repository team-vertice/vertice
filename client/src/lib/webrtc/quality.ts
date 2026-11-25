// Broadcast sending limits. Without them, the browser insists on sending more
// than the network can handle and the image freezes.
import { VIDEO } from "@/config";
import type { Quality } from "@/types/domain";
import {
  maxBandwidthDaCamera,
  type CameraQuality,
} from "./camera-quality";

export function maxBandwidth(qualidade: Quality): number {
  const base = VIDEO.bandwidthByHeight[qualidade.altura] ?? 4.5e6;
  return Math.round(
    base * (qualidade.fps >= 60 ? VIDEO.highFrameRateFactor : 1),
  );
}

export function videoConstraints(qualidade: Quality): MediaTrackConstraints {
  const restricoes: MediaTrackConstraints = {
    frameRate: { max: qualidade.fps },
  };
  if (qualidade.altura) {
    restricoes.height = { max: qualidade.altura };
    restricoes.width = { max: Math.round((qualidade.altura * 16) / 9) };
  }
  return restricoes;
}

async function ajustar(
  sender: RTCRtpSender | undefined,
  values: Partial<RTCRtpEncodingParameters>,
): Promise<void> {
  if (!sender) return;
  try {
    const parametros = sender.getParameters();
    parametros.encodings = parametros.encodings?.length
      ? parametros.encodings
      : [{}];
    Object.assign(parametros.encodings[0]!, values);
    await sender.setParameters(parametros);
  } catch (failure) {
    console.warn("Could not apply the quality limit:", failure);
  }
}

/**
 * Enforces limits per connection. It needs to be redone for each new participant,
 * and again when the connection is ready: before that the browser sometimes
 * refuses setParameters.
 */
export async function aplicarQualidadeDeEnvio(
  connection: RTCPeerConnection,
  qualidade: Quality,
  canaisDeAudio: RTCRtpTransceiver[],
): Promise<void> {
  const video = connection
    .getSenders()
    .find((item) => item.track?.kind === "video");
  await ajustar(video, {
    maxBitrate: maxBandwidth(qualidade),
    maxFramerate: qualidade.fps,
  });
  await ajustar(canaisDeAudio[1]?.sender, { maxBitrate: qualidade.audio });
}

/**
 * Same ceiling for the camera sender, which is the second video channel. The
 * screen keeps its own quality on the first one.
 */
export async function aplicarQualidadeDaCamera(
  connection: RTCPeerConnection,
  canaisDeVideo: RTCRtpTransceiver[],
  qualidade: CameraQuality,
): Promise<void> {
  await ajustar(canaisDeVideo[1]?.sender, {
    maxBitrate: maxBandwidthDaCamera(qualidade),
    maxFramerate: qualidade.fps,
  });
}
