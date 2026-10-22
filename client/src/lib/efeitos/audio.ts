// Preparo do áudio de um efeito: nunca passa de 10 s nem de 1 MB.
export const DURACAO_MAXIMA_S = 10;
export const TAMANHO_MAXIMO = 1024 * 1024;

const TAXA = 24_000;

/** PCM de 16 bits, mono, dentro de um contêiner WAV. */
function codificarWav(amostras: Float32Array, taxa: number): Blob {
  const dados = new DataView(new ArrayBuffer(44 + amostras.length * 2));
  const texto = (deslocamento: number, valor: string) =>
    [...valor].forEach((c, i) => dados.setUint8(deslocamento + i, c.charCodeAt(0)));
  texto(0, "RIFF");
  dados.setUint32(4, 36 + amostras.length * 2, true);
  texto(8, "WAVEfmt ");
  dados.setUint32(16, 16, true);
  dados.setUint16(20, 1, true); // PCM
  dados.setUint16(22, 1, true); // mono
  dados.setUint32(24, taxa, true);
  dados.setUint32(28, taxa * 2, true);
  dados.setUint16(32, 2, true);
  dados.setUint16(34, 16, true);
  texto(36, "data");
  dados.setUint32(40, amostras.length * 2, true);
  amostras.forEach((valor, i) => {
    const limitado = Math.max(-1, Math.min(1, valor));
    dados.setInt16(44 + i * 2, limitado < 0 ? limitado * 0x8000 : limitado * 0x7fff, true);
  });
  return new Blob([dados], { type: "audio/wav" });
}

/**
 * Imagem escolhida como ícone: recortada ao centro e reduzida a 64×64, para
 * caber em poucos KB. Animações viram o primeiro quadro.
 */
export async function ajustarImagem(arquivo: Blob): Promise<string> {
  const imagem = await createImageBitmap(arquivo);
  const lado = 64;
  const tela = document.createElement("canvas");
  tela.width = tela.height = lado;
  const contexto = tela.getContext("2d");
  if (!contexto) throw new Error("sem canvas");
  const corte = Math.min(imagem.width, imagem.height);
  contexto.drawImage(
    imagem,
    (imagem.width - corte) / 2,
    (imagem.height - corte) / 2,
    corte,
    corte,
    0,
    0,
    lado,
    lado,
  );
  imagem.close();
  const webp = tela.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : tela.toDataURL("image/png");
}

/** Menor trecho que ainda faz sentido como efeito. */
export const TRECHO_MINIMO_S = 0.2;

export interface Trecho {
  inicio: number;
  fim: number;
}

/** De saída, os primeiros 10 s (ou o áudio todo, se for mais curto). */
export const trechoInicial = (duracao: number): Trecho => ({
  inicio: 0,
  fim: Math.min(duracao, DURACAO_MAXIMA_S),
});

const entre = (valor: number, minimo: number, maximo: number) =>
  Math.min(Math.max(valor, minimo), Math.max(minimo, maximo));

/** Arrasta a alça da esquerda: nunca passa de 10 s de janela nem cruza a direita. */
export const moverInicio = (valor: number, fim: number): Trecho => ({
  inicio: entre(valor, Math.max(0, fim - DURACAO_MAXIMA_S), fim - TRECHO_MINIMO_S),
  fim,
});

/** Arrasta a alça da direita. */
export const moverFim = (valor: number, inicio: number, duracao: number): Trecho => ({
  inicio,
  fim: entre(valor, inicio + TRECHO_MINIMO_S, Math.min(duracao, inicio + DURACAO_MAXIMA_S)),
});

/** Desliza a janela inteira, mantendo o tamanho dela. */
export function moverTrecho(trecho: Trecho, delta: number, duracao: number): Trecho {
  const tamanho = trecho.fim - trecho.inicio;
  const inicio = entre(trecho.inicio + delta, 0, duracao - tamanho);
  return { inicio, fim: inicio + tamanho };
}

export async function decodificar(audio: Blob): Promise<AudioBuffer> {
  const contexto = new AudioContext();
  try {
    return await contexto.decodeAudioData(await audio.arrayBuffer());
  } finally {
    void contexto.close();
  }
}

/** Altura (0 a 1) de `quantos` fatias do áudio, para desenhar a forma de onda. */
export function picos(buffer: AudioBuffer, quantos: number): Float32Array {
  const resultado = new Float32Array(quantos);
  const passo = buffer.length / quantos;
  for (let canal = 0; canal < buffer.numberOfChannels; canal++) {
    const dados = buffer.getChannelData(canal);
    for (let i = 0; i < quantos; i++) {
      const de = Math.floor(i * passo);
      const ate = Math.min(buffer.length, Math.max(de + 1, Math.floor((i + 1) * passo)));
      let maior = resultado[i] ?? 0;
      for (let j = de; j < ate; j++) maior = Math.max(maior, Math.abs(dados[j] ?? 0));
      resultado[i] = maior;
    }
  }
  const topo = resultado.reduce((m, v) => Math.max(m, v), 0) || 1;
  return resultado.map((v) => v / topo);
}

/** O trecho escolhido, como WAV mono (a renderização já reamostra e mistura canais). */
export async function recortar(buffer: AudioBuffer, { inicio, fim }: Trecho): Promise<Blob> {
  const duracao = fim - inicio;
  const fora = new OfflineAudioContext(1, Math.ceil(duracao * TAXA), TAXA);
  const fonte = fora.createBufferSource();
  fonte.buffer = buffer;
  fonte.connect(fora.destination);
  fonte.start(0, inicio, duracao);
  const pronto = await fora.startRendering();
  return codificarWav(pronto.getChannelData(0), TAXA);
}

/** Toca só o trecho (fora do grafo da chamada: é uma prévia). Devolve o "parar". */
export function tocarTrecho(buffer: AudioBuffer, { inicio, fim }: Trecho, aoTerminar: () => void) {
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
      /* já tinha parado */
    }
    terminar();
  };
}
