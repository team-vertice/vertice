// Mix-minus: fallback para capturas que ainda incluem o áudio do app (Windows
// anterior ao WASAPI process-loopback e Linux sem tee seletivo). Do áudio
// capturado, subtrai o que o próprio app está tocando; o restante continua.
//
// O eco é digital, não acústico: o que volta no loopback é cópia do que
// tocamos, atrasada e com outro volume. Estimar atraso e ganho e subtrair
// resolve — não é preciso um filtro adaptativo completo.
//
// A busca do atraso (GCC-PHAT, FFTs grandes) roda no thread principal: o
// worklet manda uma amostra quando há som nosso tocando e recebe de volta o
// caminho do eco. Aqui fica só o que é barato e precisa ser contínuo.
//
// O caminho do eco é uma propriedade do sistema, não da fala: ele NÃO é
// esquecido nas pausas. Zerar o ganho a cada silêncio fazia o cancelador
// reaprender a cada frase, e enquanto isso o portão fechava a transmissão.

// Abaixo disto a referência é silêncio: nada a estimar nem a medir.
const POTENCIA_MINIMA = 1e-6;
// Pico do GCC-PHAT sobre o resto da correlação para valer como eco.
const CONFIANCA_MINIMA = 6;

class MixMinus extends AudioWorkletProcessor {
  constructor() {
    super();
    this.taxa = sampleRate;

    // Anéis alinhados no tempo: mesma posição = mesmo instante.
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
    // O pedaço que vai para o estimador: pouco mais de um segundo.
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
    // Projeções na referência alinhada, no atraso em uso: dizem quanto do eco
    // entrou e quanto sobrou, sem a música entrar na conta.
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
    const bom =
      confianca >= CONFIANCA_MINIMA && ganho > 0.02 && ganho < 4 && atraso >= 0;
    if (bom) {
      // Trocar de atraso com o ganho alto estala: o processo baixa o ganho,
      // troca, e sobe de novo (ver `process`).
      // Mesmo atraso de antes é confirmação: o ganho entra na média, porque
      // uma amostra só traz o erro da música misturada; sobrescrever fazia o
      // ganho pular e o eco vazar.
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
    // Uma entrada só, com quatro canais: capturado L/R e referência L/R.
    // Duas entradas separadas não chegavam a entregar a referência.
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
      // A estimativa trabalha com a soma dos canais; a subtração é por canal.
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

    // Pede o caminho só quando há som nosso tocando: no silêncio não há eco
    // para achar, e o caminho atual fica valendo. Travado, basta conferir de
    // vez em quando.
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

    // Só troca de atraso com o ganho baixo, senão o salto estala.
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
      // O quadro i está "quadros - i" amostras atrás da escrita.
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
        // Quanto do eco foi embora: projeção da captura na referência contra a
        // projeção do que saiu. Sem referência no segundo, vale a última.
        const entrou = this.somaCR * this.somaCR;
        const sobrou = this.somaER * this.somaER;
        this.reducao =
          entrou > 1e-18
            ? Math.min(60, 10 * Math.log10(entrou / Math.max(sobrou, 1e-30)))
            : 0;
        // Refina o ganho com o segundo inteiro, no atraso já travado: a
        // estimativa do thread principal vem de uma amostra só.
        if (this.travado && this.atraso === this.atrasoAlvo) {
          const ganhoMedido = this.somaCR / this.somaRR;
          if (ganhoMedido > 0.02 && ganhoMedido < 4)
            this.ganhoAlvo = 0.9 * this.ganhoAlvo + 0.1 * ganhoMedido;
        }
      }
      this.port.postMessage({
        tipo: "relatorio",
        // "Confiável" = o caminho do eco foi confirmado várias vezes. É o
        // sinal de que o portão pode ficar aberto e a música continuar.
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
