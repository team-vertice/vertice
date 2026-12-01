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
  // Joining starts the real microphone in parallel. Replacing the capture before that
  // settles can leave the app with the old stream, and the tone never reaches the chain.
  await waitFor(() => state.micStream || state.muted);

  const fala = await acoes.falarTom(660);
  if (!fala.tocando) return { error: "the microphone did not open" };

  const panelOpened = ui.clicar("open-audio-settings");
  await wait(500);
  // Start at half gain: the chain applies an A/B scale on top of the slider, and the
  // default 100% would already clip the tone when doubled. Half keeps both windows inside
  // the linear range and still lets the test prove that the control doubles the signal.
  ui.definir("microphone-gain", 50);
  await wait(300);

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
  // this point, and the doubled volume afterwards. The margin covers the time the voice
  // channel takes to appear on the other side.
  await wait(30000);
  const gainBefore = state.microfone.gain;
  ui.definir("microphone-gain", 100);
  await wait(800);
  console.error(
    "GANHO " +
      JSON.stringify({
        previous: gainBefore,
        applied: state.microfone.gain,
        label: ui.texto("gain-value"),
      }),
  );

  await wait(40000);
  return { falou: true };
})();
