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
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "listener");
  ui.clicar("guest-button");
  await waitFor(() => state.authenticated);
  await waitFor(() => ui.elemento("room-PATIO"));
  ui.clicar("room-PATIO");
  await waitFor(() => state.room);
  await waitFor(() => state.peers.size > 0);

  const fala = await acoes.falarTom(660);
  if (!fala.tocando) return { error: "the microphone did not open" };

  const panelOpened = ui.clicar("open-audio-settings");
  await wait(500);

  // ---- sensibilidade ----
  // The threshold is amplitude (0 to 1). With the wrong unit it would become the control
  // position, which no voice reaches, and the gate would close forever.
  const controle = ui.elemento("sensitivity");
  const previousValue = controle?.value;
  const target = previousValue === "10" ? "12" : "10";
  const changed = ui.definir("sensitivity", target) && controle?.value === target;
  await wait(1500);
  console.error(
    "FALANTE " +
      JSON.stringify({
        panelOpened,
        previousValue,
        target: target,
        changed: changed,
        threshold: state.microfone.threshold,
        gate: state.microfone.gate,
        label: ui.texto("sensitivity-value"),
      }),
  );

  // ---- microphone gain ----
  // Coordinated with the other side: it measures the quality and the normal volume before
  // this point, and the doubled volume afterwards.
  await wait(20000);
  ui.definir("microphone-gain", 200);
  await wait(800);
  console.error(
    "GANHO " +
      JSON.stringify({
        applied: state.microfone.gain,
        label: ui.texto("gain-value"),
      }),
  );

  await wait(40000);
  return { falou: true };
})();
