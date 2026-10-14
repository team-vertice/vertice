// Mede a QUALIDADE da voz que chega pelo WebRTC: um tom puro de 660 Hz tem que
// chegar puro. Distorção ("robótico") espalha energia pelos harmônicos e pelo
// resto do espectro; picotes aparecem como janelas sem som.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 160) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "anfitriao");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await esperar(() => state.room);
  if (!(await esperar(() => state.peers.size > 0))) return { erro: "ninguém conectou" };
  const peer = [...state.peers.values()][0];
  if (!(await esperar(() => playback.saidas.get(`${peer.id}:voz`)?.ganho, 160)))
    return { erro: "canal de voz não apareceu" };

  const ctx = playback.context;
  const ganho = playback.saidas.get(`${peer.id}:voz`).ganho;
  const an = ctx.createAnalyser();
  an.fftSize = 8192;
  an.smoothingTimeConstant = 0;
  ganho.connect(an);
  const espectro = new Float32Array(an.frequencyBinCount);
  const onda = new Float32Array(an.fftSize);
  const porBin = ctx.sampleRate / an.fftSize;
  const binDe = (hz) => Math.round(hz / porBin);
  const lin = (dB) => 10 ** (dB / 20);

  // Linha do tempo combinada com quem fala: ele muda a sensibilidade por volta
  // dos 2 s e dobra o ganho aos 20 s, contados do início do tom.
  await wait(5000);
  const janelas = [];
  let fundamental = -Infinity, harmonicos = -Infinity, ruido = -Infinity;
  for (let i = 0; i < 120; i += 1) {
    await wait(50);
    an.getFloatFrequencyData(espectro);
    an.getFloatTimeDomainData(onda);
    let pico = 0;
    for (const v of onda) pico = Math.max(pico, Math.abs(v));
    janelas.push(Number(pico.toFixed(4)));

    const c = binDe(660);
    let f = -Infinity;
    for (let k = c - 2; k <= c + 2; k += 1) f = Math.max(f, espectro[k]);
    fundamental = Math.max(fundamental, f);
    for (const h of [1320, 1980, 2640]) {
      const b = binDe(h);
      for (let k = b - 2; k <= b + 2; k += 1)
        harmonicos = Math.max(harmonicos, espectro[k]);
    }
    // Energia longe do tom: é aí que aparece o "robótico".
    let somaRuido = 0, n = 0;
    for (let k = binDe(300); k < binDe(5000); k += 1) {
      if (Math.abs(k - c) <= 4) continue;
      if ([1320, 1980, 2640].some((h) => Math.abs(k - binDe(h)) <= 4)) continue;
      somaRuido += lin(espectro[k]) ** 2;
      n += 1;
    }
    ruido = Math.max(ruido, 20 * Math.log10(Math.sqrt(somaRuido / n)));
  }

  const ativas = janelas.filter((p) => p > 0.02);

  const picoEm = async (segundos) => {
    let maior = 0;
    const fim = Date.now() + segundos * 1000;
    while (Date.now() < fim) {
      await wait(60);
      an.getFloatTimeDomainData(onda);
      for (const v of onda) maior = Math.max(maior, Math.abs(v));
    }
    return Number(maior.toFixed(4));
  };

  // O falante mexe nos controles de processamento por volta daqui e, ao fim,
  // dobra o ganho do microfone. As duas janelas comparam o antes e o depois.
  const picoComGanhoNormal = await picoEm(6);
  await wait(10000); // o ganho dobra por volta daqui
  const picoComGanhoDobrado = await picoEm(8);

  return {
    picoComGanhoNormal,
    picoComGanhoDobrado,
    razaoDoGanho: Number((picoComGanhoDobrado / (picoComGanhoNormal || 1)).toFixed(2)),
    fundamental_dB: Number(fundamental.toFixed(1)),
    harmonicos_dB: Number(harmonicos.toFixed(1)),
    ruidoDeFundo_dB: Number(ruido.toFixed(1)),
    pureza_dB: Number((fundamental - harmonicos).toFixed(1)),
    relacaoSinalRuido_dB: Number((fundamental - ruido).toFixed(1)),
    janelasComSom: ativas.length,
    janelasTotais: janelas.length,
    picoMedio: Number((ativas.reduce((a, b) => a + b, 0) / (ativas.length || 1)).toFixed(4)),
    picoMinimo: Number(Math.min(...(ativas.length ? ativas : [0])).toFixed(4)),
    taxaDoContexto: ctx.sampleRate,
  };
})();
