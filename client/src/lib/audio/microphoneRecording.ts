import { useAudio } from "@/stores/audio";
import { capturarDispositivo } from "./microphone";

/**
 * The recording uses the same microphone chosen in the audio panel.
 */
export async function abrirMicrofone(): Promise<MediaStream> {
  const { preferenciasDoMicrofone, microfoneId } = useAudio.getState();
  const { fluxo } = await capturarDispositivo(
    (restricoes) => navigator.mediaDevices.getUserMedia({ audio: restricoes }),
    preferenciasDoMicrofone,
    microfoneId,
  );
  return fluxo;
}
