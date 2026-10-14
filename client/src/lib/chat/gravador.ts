// Mensagem de voz: grava do microfone com o MediaRecorder, em Opus. Quem abre o
// microfone é quem chama — assim a gravação respeita o aparelho escolhido sem
// que o chat dependa do áudio da chamada.

export interface Gravacao {
  /** Termina e devolve o áudio gravado. */
  parar: () => Promise<Blob>;
  /** Descarta tudo. */
  cancelar: () => void;
  readonly mime: string;
}

// Em ordem de preferência; o Chromium (Electron) fica no primeiro.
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
  // O microfone da gravação é só dela: fecha junto, senão o LED fica aceso.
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
