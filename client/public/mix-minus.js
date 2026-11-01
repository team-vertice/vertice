// Mix-minus: fallback for captures that still include the app's audio (Windows
// before WASAPI process-loopback and Linux without selective tee). From the
// captured audio, subtract what the app itself is playing; the rest continues.
//
// The echo is digital, not acoustic: what comes back through the loopback is a copy
// of what we play, delayed and at another volume. Estimating delay and gain and
// subtracting solves it — no full adaptive filter is needed.
//
// The delay search (GCC-PHAT, large FFTs) runs on the main thread: the
// worklet sends a sample when our sound is playing and gets back the
// echo path. Only the cheap part that must be continuous stays here.
//
// The echo path is a property of the system, not of speech: it is NOT
// forgotten during pauses. Zeroing the gain on every silence made the canceller
// relearn every sentence, and meanwhile the gate closed the transmission.

// Below this, the reference is silence: nothing to estimate or measure.
const POTENCIA_MINIMA = 1e-6;
// GCC-PHAT peak over the rest of the correlation to count as echo.
const CONFIANCA_MINIMA = 6;

class MixMinus extends AudioWorkletProcessor {
  constructor() {
    super();
    this.taxa = sampleRate;

    // Rings aligned in time: same position = same instant.
    this.tamanho = 2 ** Math.ceil(Math.log2(this.taxa * 1.5));
    this.mascara = this.tamanho - 1;
    this.capturado = new Float32Array(this.tamanho);
    this.referencia = new Float32Array(this.tamanho);
    this.capturadoEsq = new Float32Array(this.tamanho);
    this.capturadoDir = new Float32Array(this.tamanho);
    this.referenciaEsq = new Float32Array(this.tamanho);
    this.referenciaDir = new Float32Array(this.tamanho);
    this.escrita = 0;
    this.amostrasVistas = 0;
    // The chunk that goes to the estimator: a little over one second.
    this.tamanhoDaAmostra = this.tamanho / 2;

    this.atraso = 0;
    this.ganho = 0;
    this.atrasoAlvo = 0;
    this.ganhoAlvo = 0;
    this.travado = false;
    this.estimativasBoas = 0;
    this.aguardando = false;
    this.blocosAtePedir = Math.round(this.taxa / 128 / 2);
    this.potenciaRefRecente = 0;
    this.blocosDaPotencia = 0;

    this.zerarMedida();
    this.reducao = 0;

    this.port.onmessage = ({ data }) => {
      if (data?.tipo === "caminho") this.receberCaminho(data);
    };
  }

  zerarMedida() {
    // Projections onto the aligned reference, at the delay in use: they say how much of the echo
    // came in and how much remains, without the music entering the count.
    this.somaCR = 0;
    this.somaER = 0;
    this.somaRR = 0;
    this.blocosDeMedida = 0;
  }

  emAnel(buffer, atras) {
    return buffer[(this.escrita - atras) & this.mascara];
  }

  emAnelFracionario(buffer, atras) {
    const inteiro = Math.floor(atras);
    const fracao = atras - inteiro;
    const amostra = this.emAnel(buffer, inteiro);
    return amostra * (1 - fracao) + this.emAnel(buffer, inteiro + 1) * fracao;
  }

  receberCaminho({ atraso, ganho, confianca }) {
    this.aguardando = false;
    const good =
      confianca >= CONFIANCA_MINIMA && ganho > 0.02 && ganho < 4 && atraso >= 0;
    if (good) {
      // Changing delay with high gain clicks: the process lowers the gain,
      // switches, and raises it again (see `process`).
      // Same delay as before is confirmation: the gain enters the average, because
      // a single sample carries the error of the mixed music; overwriting made the
      // gain jump and the echo leak.
      const confirmacao = this.travado && Math.abs(atraso - this.atrasoAlvo) < 1;
      this.ganhoAlvo = confirmacao ? 0.8 * this.ganhoAlvo + 0.2 * ganho : ganho;
      this.atrasoAlvo = confirmacao
        ? 0.8 * this.atrasoAlvo + 0.2 * atraso
        : atraso;
      this.travado = true;
      this.estimativasBoas = Math.min(this.estimativasBoas + 1, 8);
    } else {
      this.estimativasBoas = Math.max(this.estimativasBoas - 1, 0);
      if (this.estimativasBoas === 0) {
        this.travado = false;
        this.ganhoAlvo = 0;
      }
    }
  }

  pedirCaminho() {
    const n = this.tamanhoDaAmostra;
    const capturado = new Float32Array(n);
    const referencia = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      capturado[i] = this.emAnel(this.capturado, n - i);
      referencia[i] = this.emAnel(this.referencia, n - i);
    }
    this.aguardando = true;
    this.port.postMessage({ tipo: "amostras", capturado, referencia }, [
      capturado.buffer,
      referencia.buffer,
    ]);
  }

  process(entradas, saidas) {
    // One input, with four channels: captured L/R and reference L/R.
    // Two separate inputs did not manage to deliver the reference.
    const canais = entradas[0] || [];
    const capturadoE = canais[0];
    const capturadoD = canais[1] || canais[0];
    const referenciaE = canais[2];
    const referenciaD = canais[3] || canais[2];
    const saidaE = saidas[0]?.[0];
    const saidaD = saidas[0]?.[1] || saidas[0]?.[0];
    if (!saidaE) return true;
    const quadros = saidaE.length;

    let potenciaDoBloco = 0;
    for (let i = 0; i < quadros; i += 1) {
      // The estimate works with the sum of the channels; subtraction is per channel.
      const cE = capturadoE ? capturadoE[i] : 0;
      const cD = capturadoD ? capturadoD[i] : 0;
      const rE = referenciaE ? referenciaE[i] : 0;
      const rD = referenciaD ? referenciaD[i] : 0;
      this.capturadoEsq[this.escrita] = cE;
      this.capturadoDir[this.escrita] = cD;
      this.referenciaEsq[this.escrita] = rE;
      this.referenciaDir[this.escrita] = rD;
      this.capturado[this.escrita] = (cE + cD) / 2;
      const r = (rE + rD) / 2;
      this.referencia[this.escrita] = r;
      potenciaDoBloco += r * r;
      this.escrita = (this.escrita + 1) & this.mascara;
    }
    this.amostrasVistas += quadros;
    this.potenciaRefRecente += potenciaDoBloco / quadros;
    this.blocosDaPotencia += 1;

    // Ask for the path only when our sound is playing: in silence there is no echo
    // to find, and the current path stays valid. Once locked, checking every
    // now and then is enough.
    this.blocosAtePedir -= 1;
    if (this.blocosAtePedir <= 0) {
      const potencia = this.potenciaRefRecente / Math.max(1, this.blocosDaPotencia);
      if (
        !this.aguardando &&
        potencia > POTENCIA_MINIMA &&
        this.amostrasVistas >= this.tamanhoDaAmostra
      )
        this.pedirCaminho();
      const intervalo_s = this.travado && this.estimativasBoas >= 3 ? 2 : 0.5;
      this.blocosAtePedir = Math.round((this.taxa * intervalo_s) / quadros);
      this.potenciaRefRecente = 0;
      this.blocosDaPotencia = 0;
    }

    // Only change delay with low gain, otherwise the jump clicks.
    if (Math.abs(this.atraso - this.atrasoAlvo) < 0.5)
      this.atraso = this.atrasoAlvo;
    if (this.atraso !== this.atrasoAlvo) {
      if (this.ganho < 0.01) this.atraso = this.atrasoAlvo;
      else this.ganho = Math.max(0, this.ganho - 0.05);
    } else {
      const passo = 0.03;
      this.ganho += Math.max(-passo, Math.min(passo, this.ganhoAlvo - this.ganho));
    }

    for (let i = 0; i < quadros; i += 1) {
      // Frame i is "frames - i" samples behind the write position.
      const atras = quadros - i;
      const cE = this.emAnel(this.capturadoEsq, atras);
      const cD = this.emAnel(this.capturadoDir, atras);
      const rE = this.emAnelFracionario(
        this.referenciaEsq,
        atras + this.atraso,
      );
      const rD = this.emAnelFracionario(
        this.referenciaDir,
        atras + this.atraso,
      );
      const limpoE = cE - this.ganho * rE;
      const limpoD = cD - this.ganho * rD;
      saidaE[i] = limpoE;
      if (saidaD !== saidaE) saidaD[i] = limpoD;

      const c = (cE + cD) / 2;
      const r = (rE + rD) / 2;
      this.somaCR += c * r;
      this.somaER += ((limpoE + limpoD) / 2) * r;
      this.somaRR += r * r;
    }

    this.blocosDeMedida += 1;
    if (this.blocosDeMedida >= Math.round(this.taxa / quadros)) {
      const comReferencia = this.somaRR / this.taxa > POTENCIA_MINIMA;
      if (comReferencia) {
        // How much of the echo went away: projection of the capture onto the reference versus the
        // projection of what came out. Without a reference in the second, the last one holds.
        const joined = this.somaCR * this.somaCR;
        const sobrou = this.somaER * this.somaER;
        this.reducao =
          joined > 1e-18
            ? Math.min(60, 10 * Math.log10(joined / Math.max(sobrou, 1e-30)))
            : 0;
        // Refine the gain with the whole second, at the already locked delay: the
        // main-thread estimate comes from a single sample.
        if (this.travado && this.atraso === this.atrasoAlvo) {
          const ganhoMedido = this.somaCR / this.somaRR;
          if (ganhoMedido > 0.02 && ganhoMedido < 4)
            this.ganhoAlvo = 0.9 * this.ganhoAlvo + 0.1 * ganhoMedido;
        }
      }
      this.port.postMessage({
        tipo: "relatorio",
        // "Reliable" = the echo path has been confirmed several times. It is the
        // signal that the gate can stay open and the music continue.
        confiavel: this.travado && this.estimativasBoas >= 2 && this.ganho > 0.02,
        reducao_dB: Number(this.reducao.toFixed(1)),
        ganho: Number(this.ganho.toFixed(3)),
        atraso_ms: Number(((this.atraso / this.taxa) * 1000).toFixed(1)),
      });
      this.zerarMedida();
    }
    return true;
  }
}

registerProcessor("mix-minus", MixMinus);
