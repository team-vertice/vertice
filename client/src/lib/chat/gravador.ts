// Voice message: records from the microphone with MediaRecorder, in Opus. Who opens the
// microphone is the caller — so the recording respects the chosen device without
// that the chat depends on the audio of the call.

export interface Gravacao {
  /**
 * Ends and returns the recorded audio.
 */
  parar: () => Promise<Blob>;
  /**
 * Discard everything.
 */
  cancelar: () => void;
  readonly mime: string;
}

// In order of preference; Chromium (Electron) is first.
const FORMATOS = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm"];

export function formatoDeGravacao(): string {
  return FORMATOS.find((formato) => MediaRecorder.isTypeSupported(formato)) ?? "";
}

export async function comecarGravacao(
  abrirMicrofone: () => Promise<MediaStream>,
): Promise<Gravacao> {
  const fluxo = await abrirMicrofone();
  const mime = formatoDeGravacao();
  const gravador = new MediaRecorder(fluxo, mime ? { mimeType: mime } : undefined);
  const pedacos: Blob[] = [];
  gravador.ondataavailable = (evento) => {
    if (evento.data.size) pedacos.push(evento.data);
  };
  // The recording microphone is hers alone: ​​close it together, otherwise the LED will stay lit.
  const soltar = () => fluxo.getTracks().forEach((trilha) => trilha.stop());
  gravador.start();

  return {
    mime: gravador.mimeType || mime || "audio/webm",
    parar: () =>
      new Promise((resolve) => {
        gravador.onstop = () => {
          soltar();
          resolve(new Blob(pedacos, { type: gravador.mimeType || mime || "audio/webm" }));
        };
        gravador.stop();
      }),
    cancelar() {
      gravador.onstop = soltar;
      if (gravador.state !== "inactive") gravador.stop();
      else soltar();
      pedacos.length = 0;
    },
  };
}
