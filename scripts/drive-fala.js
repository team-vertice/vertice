// Cliente que fala: entra na sala e emite um tom de 660 Hz pelo caminho real do
// microfone (captura trocada, ganho, portão, transceiver, codec). Mexe nos
// controles em momentos combinados para o outro lado medir o efeito.
//
// Processamento de captura (ruído, eco, ganho automático) NÃO é testado aqui:
// trocar essas opções recaptura o dispositivo real e o tom se perde. Quem
// cuida disso é o teste de controles, com o microfone de verdade.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const esperar = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "ouvinte");
  ui.clicar("botao-visitante");
  await esperar(() => state.authenticated);
  await esperar(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await esperar(() => state.room);
  await esperar(() => state.peers.size > 0);

  const fala = await acoes.falarTom(660);
  if (!fala.tocando) return { erro: "o microfone não abriu" };

  const painelAbriu = ui.clicar("botao-ajustes-de-audio");
  await wait(500);

  // ---- sensibilidade ----
  // O limiar é amplitude (0 a 1). Com a unidade errada ele viraria a posição do
  // controle, que nenhuma voz alcança, e o portão fecharia para sempre.
  const controle = ui.elemento("sensibilidade");
  const valorAnterior = controle?.value;
  const alvo = valorAnterior === "10" ? "12" : "10";
  const mudou = ui.definir("sensibilidade", alvo) && controle?.value === alvo;
  await wait(1500);
  console.error(
    "FALANTE " +
      JSON.stringify({
        painelAbriu,
        valorAnterior,
        alvo,
        mudou,
        limiar: state.microfone.limiar,
        portao: state.microfone.portao,
        rotulo: ui.texto("valor-sensibilidade"),
      }),
  );

  // ---- ganho do microfone ----
  // Combinado com o outro lado: ele mede a qualidade e o volume normal antes
  // daqui, e o volume dobrado depois.
  await wait(20000);
  ui.definir("ganho-do-microfone", 200);
  await wait(800);
  console.error(
    "GANHO " +
      JSON.stringify({
        aplicado: state.microfone.ganho,
        rotulo: ui.texto("valor-ganho"),
      }),
  );

  await wait(40000);
  return { falou: true };
})();
