// Limites de envio da transmissão. Sem eles o navegador insiste em mandar mais
// do que a rede aguenta e a imagem trava.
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
  valores: Partial<RTCRtpEncodingParameters>,
): Promise<void> {
  if (!sender) return;
  try {
    const parametros = sender.getParameters();
    parametros.encodings = parametros.encodings?.length
      ? parametros.encodings
      : [{}];
    Object.assign(parametros.encodings[0]!, valores);
    await sender.setParameters(parametros);
  } catch (erro) {
    console.warn("Não apliquei o limite de qualidade:", erro);
  }
}

/**
 * Aplica os limites por conexão. Precisa ser refeito a cada participante novo,
 * e de novo quando a conexão fica pronta: antes disso o navegador às vezes
 * recusa o setParameters.
 */
export async function aplicarQualidadeDeEnvio(
  conexao: RTCPeerConnection,
  qualidade: Qualidade,
  canaisDeAudio: RTCRtpTransceiver[],
): Promise<void> {
  const video = conexao
    .getSenders()
    .find((item) => item.track?.kind === "video");
  await ajustar(video, {
    maxBitrate: bandaMaxima(qualidade),
    maxFramerate: qualidade.fps,
  });
  await ajustar(canaisDeAudio[1]?.sender, { maxBitrate: qualidade.audio });
}
