import { useAudio } from "@/stores/audio";
import { captureDevice } from "./microphone";

/**
 * The recording uses the same microphone chosen in the audio panel.
 */
export async function openMicrophone(): Promise<MediaStream> {
  const { preferenciasDoMicrofone, microfoneId } = useAudio.getState();
  const { stream } = await captureDevice(
    (constraints) => navigator.mediaDevices.getUserMedia({ audio: constraints }),
    preferenciasDoMicrofone,
    microfoneId,
  );
  return stream;
}
