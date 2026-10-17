class ProcessLoopback extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capacidade = 96000;
    this.esquerda = new Float32Array(this.capacidade);
    this.direita = new Float32Array(this.capacidade);
    this.escrita = 0;
    this.posicao = 0;
    this.passosPorAmostra = 48000 / sampleRate;
    this.port.onmessage = ({ data }) => this.receber(data);
  }

  receber(pcm) {
    const bytes = pcm instanceof Uint8Array ? pcm : new Uint8Array(pcm);
    const amostras = new Int16Array(
      bytes.buffer,
      bytes.byteOffset,
      Math.floor(bytes.byteLength / 2),
    );
    for (let i = 0; i + 1 < amostras.length; i += 2) {
      const posicao = this.escrita % this.capacidade;
      this.esquerda[posicao] = amostras[i] / 32768;
      this.direita[posicao] = amostras[i + 1] / 32768;
      this.escrita += 1;
    }
    const menorPosicao = this.escrita - this.capacidade + 2;
    if (this.posicao < menorPosicao) this.posicao = Math.max(0, menorPosicao);
  }

  process(_entradas, saidas) {
    const esquerda = saidas[0]?.[0];
    const direita = saidas[0]?.[1] || esquerda;
    if (!esquerda) return true;

    for (let i = 0; i < esquerda.length; i += 1) {
      const base = Math.floor(this.posicao);
      if (base + 1 >= this.escrita) {
        esquerda[i] = 0;
        if (direita !== esquerda) direita[i] = 0;
        continue;
      }
      const fracao = this.posicao - base;
      const atual = base % this.capacidade;
      const seguinte = (base + 1) % this.capacidade;
      esquerda[i] =
        this.esquerda[atual] * (1 - fracao) + this.esquerda[seguinte] * fracao;
      if (direita !== esquerda)
        direita[i] =
          this.direita[atual] * (1 - fracao) +
          this.direita[seguinte] * fracao;
      this.posicao += this.passosPorAmostra;
    }
    return true;
  }
}

registerProcessor("process-loopback", ProcessLoopback);