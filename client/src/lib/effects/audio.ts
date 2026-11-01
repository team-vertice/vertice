// Preparing the audio for an effect: never exceeds 10 s or 1 MB.
export const DURACAO_MAXIMA_S = 10;
export const TAMANHO_MAXIMO = 1024 * 1024;

const TAXA = 24_000;

/**
 * 16-bit PCM, mono, inside a WAV container.
 */
function codificarWav(amostras: Float32Array, taxa: number): Blob {
  const data = new DataView(new ArrayBuffer(44 + amostras.length * 2));
  const text = (deslocamento: number, value: string) =>
    [...value].forEach((c, i) => data.setUint8(deslocamento + i, c.charCodeAt(0)));
  text(0, "RIFF");
  data.setUint32(4, 36 + amostras.length * 2, true);
  text(8, "WAVEfmt ");
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true); // PCM
  data.setUint16(22, 1, true); // mono
  data.setUint32(24, taxa, true);
  data.setUint32(28, taxa * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  text(36, "data");
  data.setUint32(40, amostras.length * 2, true);
  amostras.forEach((value, i) => {
    const limitado = Math.max(-1, Math.min(1, value));
    data.setInt16(44 + i * 2, limitado < 0 ? limitado * 0x8000 : limitado * 0x7fff, true);
  });
  return new Blob([data], { type: "audio/wav" });
}

/**
 * Image chosen as icon: cropped in the center and reduced to 64×64, to
 * fit into a few KB. Animations saw the first frame.
 */
export async function ajustarImagem(file: Blob): Promise<string> {
  const imagem = await createImageBitmap(file);
  const lado = 64;
  const screen = document.createElement("canvas");
  screen.width = screen.height = lado;
  const contexto = screen.getContext("2d");
  if (!contexto) throw new Error("sem canvas");
  const cut = Math.min(imagem.width, imagem.height);
  contexto.drawImage(
    imagem,
    (imagem.width - cut) / 2,
    (imagem.height - cut) / 2,
    cut,
    cut,
    0,
    0,
    lado,
    lado,
  );
  imagem.close();
  const webp = screen.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : screen.toDataURL("image/png");
}

/**
 * Shortest excerpt that still makes sense as an effect.
 */
export const TRECHO_MINIMO_S = 0.2;

export interface Snippet {
  inicio: number;
  fim: number;
}

/**
 * Output, the first 10 s (or the entire audio, if shorter).
 */
export const trechoInicial = (duracao: number): Snippet => ({
  inicio: 0,
  fim: Math.min(duracao, DURACAO_MAXIMA_S),
});

const entre = (value: number, minimo: number, maximo: number) =>
  Math.min(Math.max(value, minimo), Math.max(minimo, maximo));

/**
 * Drag the left handle: it never goes beyond 10 seconds of window or crosses to the right.
 */
export const moverInicio = (value: number, fim: number): Snippet => ({
  inicio: entre(value, Math.max(0, fim - DURACAO_MAXIMA_S), fim - TRECHO_MINIMO_S),
  fim,
});

/**
 * Drag the right handle.
 */
export const moverFim = (value: number, start: number, duracao: number): Snippet => ({
  inicio: start,
  fim: entre(value, start + TRECHO_MINIMO_S, Math.min(duracao, start + DURACAO_MAXIMA_S)),
});

/**
 * Slides the entire window, maintaining its size.
 */
export function moverTrecho(trecho: Snippet, delta: number, duracao: number): Snippet {
  const size = trecho.fim - trecho.inicio;
  const start = entre(trecho.inicio + delta, 0, duracao - size);
  return { inicio: start, fim: start + size };
}

export async function decodificar(audio: Blob): Promise<AudioBuffer> {
  const contexto = new AudioContext();
  try {
    return await contexto.decodeAudioData(await audio.arrayBuffer());
  } finally {
    void contexto.close();
  }
}

/**
 * Height (0 to 1) of `quantos` audio slices, to draw the waveform.
 */
export function picos(buffer: AudioBuffer, quantos: number): Float32Array {
  const resultado = new Float32Array(quantos);
  const passo = buffer.length / quantos;
  for (let canal = 0; canal < buffer.numberOfChannels; canal++) {
    const data = buffer.getChannelData(canal);
    for (let i = 0; i < quantos; i++) {
      const de = Math.floor(i * passo);
      const until = Math.min(buffer.length, Math.max(de + 1, Math.floor((i + 1) * passo)));
      let maior = resultado[i] ?? 0;
      for (let j = de; j < until; j++) maior = Math.max(maior, Math.abs(data[j] ?? 0));
      resultado[i] = maior;
    }
  }
  const topo = resultado.reduce((m, v) => Math.max(m, v), 0) || 1;
  return resultado.map((v) => v / topo);
}

/**
 * The chosen section, such as WAV mono (the rendering already resamples and mixes channels).
 */
export async function recortar(buffer: AudioBuffer, { inicio, fim }: Snippet): Promise<Blob> {
  const duracao = fim - inicio;
  const fora = new OfflineAudioContext(1, Math.ceil(duracao * TAXA), TAXA);
  const fonte = fora.createBufferSource();
  fonte.buffer = buffer;
  fonte.connect(fora.destination);
  fonte.start(0, inicio, duracao);
  const pronto = await fora.startRendering();
  return codificarWav(pronto.getChannelData(0), TAXA);
}

/**
 * Only play the part (outside the call graph: it is a preview). Returns "stop".
 */
export function playSnippet(buffer: AudioBuffer, { inicio, fim }: Snippet, aoTerminar: () => void) {
  const contexto = new AudioContext();
  const fonte = contexto.createBufferSource();
  fonte.buffer = buffer;
  fonte.connect(contexto.destination);
  let encerrado = false;
  const terminar = () => {
    if (encerrado) return;
    encerrado = true;
    void contexto.close();
    aoTerminar();
  };
  fonte.onended = terminar;
  fonte.start(0, inicio, fim - inicio);
  return () => {
    try {
      fonte.stop();
    } catch {
      /*
 * had already stopped
 */
    }
    terminar();
  };
}
