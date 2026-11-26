// Speaking client: enters the room and emits a 660 Hz tone through the real
// microphone path (swapped capture, gain, gate, transceiver, codec). Adjusts the
// controls at coordinated times so the other side can measure the effect.
//
// Capture processing (noise, echo, automatic gain) is NOT tested here:
// changing these options recaptures the real device and the tone is lost. That
// is handled by the controls test, with the real microphone.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  ui.definir("entrada-nome", "ouvinte");
  ui.clicar("botao-visitante");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("sala-PATIO"));
  ui.clicar("sala-PATIO");
  await waitFor(() => state.room);
  await waitFor(() => state.peers.size > 0);

  const fala = await acoes.falarTom(660);
  if (!fala.tocando) return { erro: "the microphone did not open" };

  const painelAbriu = ui.clicar("abrir-ajustes-de-audio");
  await wait(500);

  // ---- sensibilidade ----
  // The threshold is amplitude (0 to 1). With the wrong unit it would become the control
  // position, which no voice reaches, and the gate would close forever.
  const controle = ui.elemento("sensibilidade");
  const valorAnterior = controle?.value;
  const target = valorAnterior === "10" ? "12" : "10";
  const changed = ui.definir("sensibilidade", target) && controle?.value === target;
  await wait(1500);
  console.error(
    "FALANTE " +
      JSON.stringify({
        painelAbriu,
        valorAnterior,
        alvo: target,
        mudou: changed,
        limiar: state.microfone.limiar,
        portao: state.microfone.portao,
        rotulo: ui.texto("valor-sensibilidade"),
      }),
  );

  // ---- microphone gain ----
  // Coordinated with the other side: it measures the quality and the normal volume before
  // this point, and the doubled volume afterwards.
  await wait(20000);
  ui.definir("ganho-do-microfone", 200);
  await wait(800);
  console.error(
    "GANHO " +
      JSON.stringify({
        aplicado: state.microfone.gain,
        rotulo: ui.texto("valor-ganho"),
      }),
  );

  await wait(40000);
  return { falou: true };
})();
