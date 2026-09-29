// Mix-minus: do áudio capturado do sistema, subtrai o que o próprio app está
// tocando. No Windows o loopback entrega a mistura inteira — inclusive as vozes
// da chamada — e cortar tudo enquanto alguém fala (o "portão") estraga a
// música compartilhada. Aqui o som dos outros programas continua passando e só
// a nossa contribuição sai fora.
//
// O eco é digital, não acústico: o que volta no loopback é cópia do que
// tocamos, atrasada e com outro volume. Estimar atraso e ganho e subtrair
// resolve — não é preciso um filtro adaptativo completo.
const DECIMACAO = 16;

class MixMinus extends AudioWorkletProcessor {
  constructor() {
    super();
    this.taxa = sampleRate;

    // Dois anéis alinhados no tempo: mesma posição = mesmo instante.
    this.tamanho = 2 ** Math.ceil(Math.log2(this.taxa * 1.5));
    this.mascara = this.tamanho - 1;
    this.referencia = new Float32Array(this.tamanho);
    this.capturado = new Float32Array(this.tamanho);
    this.capturadoEsq = new Float32Array(this.tamanho);
    this.capturadoDir = new Float32Array(this.tamanho);
    this.referenciaEsq = new Float32Array(this.tamanho);
    this.referenciaDir = new Float32Array(this.tamanho);
    this.escrita = 0;
    this.amostrasVistas = 0;

    // Versões decimadas, para a busca grossa de atraso caber no tempo real.
    this.atrasoMaximo = Math.ceil(this.taxa * 0.3);
    this.janelaGrossa = 256;
    this.lagsGrossos = Math.ceil(this.atrasoMaximo / DECIMACAO);
    this.tamanhoD = 2 ** Math.ceil(
      Math.log2(this.janelaGrossa + this.lagsGrossos + 8),
    );
    this.mascaraD = this.tamanhoD - 1;
    this.referenciaD = new Float32Array(this.tamanhoD);
    this.capturadoD = new Float32Array(this.tamanhoD);
    this.escritaD = 0;
    this.contadorDecimacao = 0;
    this.acumuladoRef = 0;
    this.acumuladoCap = 0;

    this.atraso = 0;
    this.ganho = 0;
    this.atrasoAlvo = 0;
    this.ganhoAlvo = 0;
    this.blocosAteEstimar = 40;
    this.estimativasBoas = 0;

    this.energiaEntrada = 0;
    this.energiaSaida = 0;
    this.energiaRefEntrada = 0;
    this.blocosDeMedida = 0;
  }

  emAnel(buffer, mascara, escrita, atras) {
    return buffer[(escrita - atras) & mascara];
  }

  // Mede, para um atraso dado, o melhor ganho e o quanto ele reduz o resíduo.
  avaliar(atraso, janela) {
    let produto = 0;
    let energiaRef = 0;
    let energiaCap = 0;
    for (let k = 1; k <= janela; k += 1) {
      const c = this.emAnel(this.capturado, this.mascara, this.escrita, k);
      const r = this.emAnel(this.referencia, this.mascara, this.escrita, k + atraso);
      produto += c * r;
      energiaRef += r * r;
      energiaCap += c * c;
    }
    if (energiaRef < 1e-6 || energiaCap < 1e-6) return null;
    const ganho = produto / energiaRef;
    let erro = 0;
    for (let k = 1; k <= janela; k += 1) {
      const c = this.emAnel(this.capturado, this.mascara, this.escrita, k);
      const r = this.emAnel(this.referencia, this.mascara, this.escrita, k + atraso);
      const e = c - ganho * r;
      erro += e * e;
    }
    return { ganho, erro, energiaCap, proporcao: erro / energiaCap };
  }

  // Busca o atraso que melhor explica o capturado a partir da referência.
  estimar() {
    // Enquanto o atraso atual continuar explicando bem, não mexe nele: trocar
    // de atraso zera o ganho, e um sinal repetitivo (um tom) casa igualmente
    // bem em vários pontos, fazendo a estimativa passear sem parar.
    if (this.ganho > 0.01) {
      const atual = this.avaliar(this.atraso, 1024);
      if (atual && atual.proporcao < 0.97) {
        this.atrasoAlvo = this.atraso;
        this.ganhoAlvo =
          atual.ganho > 0.02 && atual.ganho < 4 ? atual.ganho : 0;
        this.estimativasBoas = this.ganhoAlvo
          ? Math.min(this.estimativasBoas + 1, 8)
          : Math.max(this.estimativasBoas - 1, 0);
        return;
      }
    }
    let energiaCap = 0;
    for (let k = 1; k <= this.janelaGrossa; k += 1) {
      const v = this.emAnel(this.capturadoD, this.mascaraD, this.escritaD, k);
      energiaCap += v * v;
    }
    if (energiaCap < 1e-6) return; // sem som capturado: nada a estimar

    let melhorPontuacao = 0;
    let melhorLag = -1;
    for (let lag = 0; lag < this.lagsGrossos; lag += 1) {
      let produto = 0;
      let energiaRef = 0;
      for (let k = 1; k <= this.janelaGrossa; k += 1) {
        const c = this.emAnel(this.capturadoD, this.mascaraD, this.escritaD, k);
        const r = this.emAnel(
          this.referenciaD,
          this.mascaraD,
          this.escritaD,
          k + lag,
        );
        produto += c * r;
        energiaRef += r * r;
      }
      if (energiaRef < 1e-6 || produto <= 0) continue;
      const pontuacao = (produto * produto) / energiaRef;
      if (pontuacao > melhorPontuacao) {
        melhorPontuacao = pontuacao;
        melhorLag = lag;
      }
    }
    // Nosso som costuma ser minoria na mistura (o outro programa domina), por
    // isso não dá para exigir correlação alta. Quem decide é o resíduo: só
    // subtrai se subtrair realmente reduzir a energia.
    if (melhorLag < 0) {
      this.ganhoAlvo = 0;
      return;
    }

    // Refina em torno do palpite, agora amostra a amostra.
    const centro = melhorLag * DECIMACAO;
    const janelaFina = 1024;
    let melhorErro = Infinity;
    let melhorAtraso = centro;
    let melhorGanho = 0;
    for (
      let atraso = Math.max(0, centro - DECIMACAO);
      atraso <= centro + DECIMACAO;
      atraso += 1
    ) {
      let produto = 0;
      let energiaRef = 0;
      for (let k = 1; k <= janelaFina; k += 1) {
        const c = this.emAnel(this.capturado, this.mascara, this.escrita, k);
        const r = this.emAnel(
          this.referencia,
          this.mascara,
          this.escrita,
          k + atraso,
        );
        produto += c * r;
        energiaRef += r * r;
      }
      if (energiaRef < 1e-6) continue;
      const g = produto / energiaRef;
      let erro = 0;
      for (let k = 1; k <= janelaFina; k += 1) {
        const c = this.emAnel(this.capturado, this.mascara, this.escrita, k);
        const r = this.emAnel(
          this.referencia,
          this.mascara,
          this.escrita,
          k + atraso,
        );
        const e = c - g * r;
        erro += e * e;
      }
      if (erro < melhorErro) {
        melhorErro = erro;
        melhorAtraso = atraso;
        melhorGanho = g;
      }
    }

    const avaliacao = this.avaliar(melhorAtraso, janelaFina);
    const ajudou = avaliacao && avaliacao.proporcao < 0.97;
    const ganhoRazoavel = melhorGanho > 0.02 && melhorGanho < 4;
    this.atrasoAlvo = melhorAtraso;
    this.ganhoAlvo = ajudou && ganhoRazoavel ? melhorGanho : 0;
    this.estimativasBoas = this.ganhoAlvo
      ? Math.min(this.estimativasBoas + 1, 8)
      : Math.max(this.estimativasBoas - 1, 0);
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

    for (let i = 0; i < quadros; i += 1) {
      // A estimativa trabalha com a soma dos canais; a subtração é por canal.
      const c = capturadoE ? (capturadoE[i] + (capturadoD ? capturadoD[i] : 0)) / 2 : 0;
      const r = referenciaE ? (referenciaE[i] + (referenciaD ? referenciaD[i] : 0)) / 2 : 0;
      this.capturadoEsq[this.escrita] = capturadoE ? capturadoE[i] : 0;
      this.capturadoDir[this.escrita] = capturadoD ? capturadoD[i] : 0;
      this.referenciaEsq[this.escrita] = referenciaE ? referenciaE[i] : 0;
      this.referenciaDir[this.escrita] = referenciaD ? referenciaD[i] : 0;
      this.capturado[this.escrita] = c;
      this.referencia[this.escrita] = r;
      this.energiaRefEntrada += r * r;
      this.escrita = (this.escrita + 1) & this.mascara;

      // Média simples antes de decimar, para não criar aliasing na busca.
      this.acumuladoCap += c;
      this.acumuladoRef += r;
      this.contadorDecimacao += 1;
      if (this.contadorDecimacao === DECIMACAO) {
        this.capturadoD[this.escritaD] = this.acumuladoCap / DECIMACAO;
        this.referenciaD[this.escritaD] = this.acumuladoRef / DECIMACAO;
        this.escritaD = (this.escritaD + 1) & this.mascaraD;
        this.contadorDecimacao = 0;
        this.acumuladoCap = 0;
        this.acumuladoRef = 0;
      }
    }
    this.amostrasVistas += quadros;

    this.blocosAteEstimar -= 1;
    if (
      this.blocosAteEstimar <= 0 &&
      this.amostrasVistas > this.atrasoMaximo + this.taxa * 0.1
    ) {
      this.estimar();
      this.blocosAteEstimar = Math.round(this.taxa / quadros / 2); // ~2x/s
    }

    // Só troca de atraso com o ganho baixo, senão o salto estala.
    if (this.atraso !== this.atrasoAlvo) {
      if (this.ganho < 0.01) this.atraso = this.atrasoAlvo;
      else this.ganho = Math.max(0, this.ganho - 0.05);
    } else {
      const passo = 0.03;
      this.ganho += Math.max(
        -passo,
        Math.min(passo, this.ganhoAlvo - this.ganho),
      );
    }

    for (let i = 0; i < quadros; i += 1) {
      // O quadro i está "quadros - i" amostras atrás da escrita.
      const atras = quadros - i;
      const cE = this.emAnel(this.capturadoEsq, this.mascara, this.escrita, atras);
      const cD = this.emAnel(this.capturadoDir, this.mascara, this.escrita, atras);
      const rE = this.ganho
        ? this.emAnel(this.referenciaEsq, this.mascara, this.escrita, atras + this.atraso)
        : 0;
      const rD = this.ganho
        ? this.emAnel(this.referenciaDir, this.mascara, this.escrita, atras + this.atraso)
        : 0;
      const limpoE = cE - this.ganho * rE;
      const limpoD = cD - this.ganho * rD;
      saidaE[i] = limpoE;
      if (saidaD !== saidaE) saidaD[i] = limpoD;
      this.energiaEntrada += cE * cE;
      this.energiaSaida += limpoE * limpoE;
    }

    this.blocosDeMedida += 1;
    if (this.blocosDeMedida >= Math.round(this.taxa / quadros)) {
      const reducao =
        this.energiaEntrada > 1e-6
          ? 10 *
            Math.log10(this.energiaEntrada / Math.max(this.energiaSaida, 1e-12))
          : 0;
      this.port.postMessage({
        // "Confiável" = várias estimativas seguidas aceitaram um ganho. É o
        // sinal de que o portão pode ficar aberto e a música continuar.
        confiavel: this.estimativasBoas >= 3 && this.ganho > 0.02,
        nivelCapturado: Number(Math.sqrt(this.energiaEntrada / (this.taxa || 1)).toFixed(5)),
        nivelReferencia: Number(Math.sqrt(this.energiaRefEntrada / (this.taxa || 1)).toFixed(5)),
        reducao_dB: Number(reducao.toFixed(1)),
        ganho: Number(this.ganho.toFixed(3)),
        atraso_ms: Number(((this.atraso / this.taxa) * 1000).toFixed(1)),
      });
      this.energiaEntrada = 0;
      this.energiaSaida = 0;
      this.energiaRefEntrada = 0;
      this.blocosDeMedida = 0;
    }
    return true;
  }
}

registerProcessor("mix-minus", MixMinus);
