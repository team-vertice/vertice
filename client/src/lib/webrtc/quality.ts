// Broadcast sending limits. Without them, the browser insists on sending more
// than the network can handle and the image freezes.
import { VIDEO } from "@/config";
import type { Qualidade } from "@/types/domain";

export function bandaMaxima(qualidade: Qualidade): number {
  const base = VIDEO.bandaPorAltura[qualidade.altura] ?? 4.5e6;
  return Math.round(
    base * (qualidade.fps >= 60 ? VIDEO.fatorDeQuadrosAltos : 1),
  );
}

export function restricoesDeVideo(qualidade: Qualidade): MediaTrackConstraints {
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
  } catch (erro) {
    console.warn("Não apliquei o limite de qualidade:", erro);
  }
}

/**
 * Enforces limits per connection. It needs to be redone for each new participant,
 * and again when the connection is ready: before that the browser sometimes
 * refuses setParameters.
 */
export async function aplicarQualidadeDeEnvio(
  connection: RTCPeerConnection,
  qualidade: Qualidade,
  canaisDeAudio: RTCRtpTransceiver[],
): Promise<void> {
  const video = connection
    .getSenders()
    .find((item) => item.track?.kind === "video");
  await ajustar(video, {
    maxBitrate: bandaMaxima(qualidade),
    maxFramerate: qualidade.fps,
  });
  await ajustar(canaisDeAudio[1]?.sender, { maxBitrate: qualidade.audio });
}
