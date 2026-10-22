import { useAudio } from "@/stores/audio";
import { capturarDispositivo } from "./microfone";

/** A gravação usa o mesmo microfone escolhido no painel de áudio. */
export async function abrirMicrofone(): Promise<MediaStream> {
  const { preferenciasDoMicrofone, microfoneId } = useAudio.getState();
  const { fluxo } = await capturarDispositivo(
    (restricoes) => navigator.mediaDevices.getUserMedia({ audio: restricoes }),
    preferenciasDoMicrofone,
    microfoneId,
  );
  return fluxo;
}
