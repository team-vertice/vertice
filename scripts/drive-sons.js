// Plays each notification and measures the app output: "no error" alone proves nothing.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "teste");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await esperar(() => state.room);

  const ctx = playback.context;
  await ctx.resume();
  const medidor = ctx.createAnalyser();
  medidor.fftSize = 2048;
  playback.master.connect(medidor);
  const buffer = new Float32Array(medidor.fftSize);
  const pico = async (ms) => {
    let p = 0;
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      await wait(30);
      medidor.getFloatTimeDomainData(buffer);
      for (const v of buffer) p = Math.max(p, Math.abs(v));
    }
    return Number(p.toFixed(4));
  };

  const resultado = { silencioDeBase: await pico(400), avisos: {} };
  for (const evento of ["entrou", "saiu", "microfone", "surdez", "tela"]) {
    avisos.tocar(evento);
    resultado.avisos[evento] = await pico(1200);
    await wait(400);
  }
  resultado.decodificados = [...avisos.decodificados().entries()].map(
    ([nome, b]) => `${nome}:${b ? Math.round(b.duration * 1000) + "ms" : "falhou"}`,
  );

  // Going deaf mutes the voices (their bus), not the app: the deafness
  // notification itself plays, as confirmation. Room notifications (someone entered)
  // are muted in the runtime, which is what decides what plays while deaf.
  await wait(300);
  await acoes.alternarSurdez();
  resultado.confirmacaoDaSurdez = await pico(1200);
  resultado.vozesComSurdez = playback.vozes?.gain.value ?? null;
  resultado.masterComSurdez = playback.master?.gain.value ?? null;
  await acoes.alternarSurdez();
  await wait(1500);

  // Turned off in the settings, it does not play either.
  avisos.definirAtivos(false);
  avisos.tocar("entrou");
  resultado.desligado = await pico(1200);
  return resultado;
})();
