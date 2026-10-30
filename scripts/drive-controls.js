// Exercises the local controls with a real participant in the room.
(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const r = {};
  const waitFor = async (condicao, tentativas = 60) => {
    for (let i = 0; i < tentativas; i += 1) {
      if (condicao()) return true;
      await wait(250);
    }
    return false;
  };
  ui.definir("entrada-nome", "anfitriao");
  ui.clicar("botao-visitante");
  if (!(await waitFor(() => state.authenticated)))
    return { erro: "did not authenticate" };
  if (!(await waitFor(() => ui.elemento("sala-PATIO"))))
    return { erro: "room did not appear" };
  ui.clicar("sala-PATIO");
  if (!(await waitFor(() => state.room))) return { erro: "did not join the room" };

  // shares screen + PC sound, so the stream track exists
  ui.clicar("botao-tela");
  for (let i = 0; i < 60 && !document.querySelector(".share-source"); i += 1)
    await wait(250);
  if (!document.querySelector(".share-source"))
    return { ...r, erro: "picker did not list sources" };
  document.querySelector(".share-source").click();
  await wait(300);
  ui.marcar("com-audio", true);
  // quality chosen before sharing
  ui.definir("resolucao", 720);
  ui.definir("taxa-de-quadros", 15);
  ui.clicar("confirmar-compartilhamento");
  if (!(await waitFor(() => state.screenSharing, 140)))
    return { ...r, erro: "did not start sharing" };
  // The dimensions only show up once the first frames go out.
  let video = {};
  for (let i = 0; i < 24; i += 1) {
    video = state.screenStream?.getVideoTracks()[0]?.getSettings() || {};
    if (video.height) break;
    await wait(250);
  }
  r.qualidade = {
    escolhida: state.qualidade,
    alturaDaTrack: video.height,
    fpsDaTrack: video.frameRate,
    persistida: JSON.parse(localStorage.getItem("vertice-qualidade") || "{}"),
  };

  // waits for the other participant to connect and send the tracks
  if (!(await waitFor(() => playback.saidas.size, 120)))
    return { ...r, erro: "no participant connected" };
  await wait(1500);
  const peer = [...state.peers.values()][0];
  r.peerConectado = Boolean(peer);
  if (!peer) return r;
  // Tracks whether the participant disappears along the way.
  window.__linhaDoTempo = [];
  setInterval(
    () =>
      window.__linhaDoTempo.push(
        `${Math.round(performance.now() / 1000)}s:${state.peers.size}`,
      ),
    2000,
  );
  // With SFU the limit is applied once, when sending to the server — no longer per
  // participant. It shows up on the producer.
  for (let i = 0; i < 20; i += 1) {
    r.qualidade.bandaMaxima =
      trilhasEnviadas().find((t) => t.tipo === "tela")?.maxBitrate ?? null;
    if (r.qualidade.bandaMaxima) break;
    await wait(250);
  }
  // The stream sound bitrate is applied when sending to the SFU; the consumer does
  // not report it back, so this is where it gets verified.
  r.taxaEnviadaDoSom =
    trilhasEnviadas().find((t) => t.tipo === "somDaTela")?.maxBitrate ?? null;
  r.canaisDeAudio = [...playback.saidas.keys()].map((k) => k.split(":")[1]).sort();

  // ---- my microphone (separate config) ----
  ui.clicar("botao-ajustes-de-audio");
  await wait(200);
  r.painelDeAudioAbriu = ui.existe("painel-de-audio");
  ui.clicar("botao-microfone");
  for (let i = 0; i < 40 && state.muted; i += 1) await wait(100);
  r.microfoneLigado = !state.muted;
  ui.definir("ganho-do-microfone", 150);
  await wait(200);
  r.ganhoDoMicrofone = state.microfone.ganho;
  ui.marcar("cancelamento-de-ruido", false);
  // The change may require recapturing the microphone, which takes much longer
  // than a fixed time; waits for the track to reflect the choice.
  await waitFor(
    () =>
      state.micSource?.getAudioTracks()[0]?.getSettings()?.noiseSuppression ===
      false,
    40,
  );
  r.cancelamentoDeRuido = state.micPrefs.noiseSuppression;
  const naTrack = () => state.micSource?.getAudioTracks()[0]?.getSettings() ?? {};
  r.ruidoNaTrack = naTrack().noiseSuppression;

  // Echo and automatic gain follow the same path: what matters is what the
  // browser applied to the capture, not what the interface checked.
  ui.marcar("cancelamento-de-eco", false);
  await waitFor(() => naTrack().echoCancellation === false, 40);
  r.cancelamentoDeEco = state.micPrefs.echoCancellation;
  r.ecoNaTrack = naTrack().echoCancellation;

  ui.marcar("ganho-automatico", false);
  await waitFor(() => naTrack().autoGainControl === false, 40);
  r.ganhoAutomatico = state.micPrefs.autoGainControl;
  r.automaticoNaTrack = naTrack().autoGainControl;

  // And they take effect again when turned back on.
  ui.marcar("cancelamento-de-eco", true);
  await waitFor(() => naTrack().echoCancellation === true, 40);
  r.ecoReligado = naTrack().echoCancellation;

  // ---- volume geral ----
  ui.definir("volume-geral", 50);
  await wait(150);
  r.volumeGeral = playback.master?.gain.value ?? null;

  // ---- headphones: mutes the voices and closes the microphone ----
  // The master volume stays up on purpose: the app's own notifications still
  // need to be heard (that is how the person knows they went deaf).
  ui.clicar("botao-surdez");
  await wait(700);
  r.surdo = {
    ganhoDasVozes: playback.vozes?.gain.value,
    ganhoGeral: playback.master?.gain.value,
    microfoneMudo: state.muted,
  };
  ui.clicar("botao-surdez");
  await wait(900);
  r.voltouDaSurdez = {
    ganhoDasVozes: playback.vozes?.gain.value,
    microfoneVoltou: !state.muted,
  };

  // ---- volume por participante ----
  r.diagnostico = {
    peers: state.peers.size,
    linhaDoTempo: window.__linhaDoTempo,
    cartoes: document.querySelectorAll(".participant").length,
  };
  r.botaoDeVolumeExiste = ui.existe(`abrir-volume-${peer.id}`);
  ui.clicar(`abrir-volume-${peer.id}`);
  await wait(300);
  r.painelDeVolumeAbriu = ui.existe("painel-de-volume");
  r.sliderDeTransmissaoVisivel = ui.existe("volume-transmissao");
  ui.definir("volume-voz", 0);
  ui.definir("volume-transmissao", 150);
  await wait(300);
  r.ganhoDaVoz = playback.saidas.get(`${peer.id}:voz`)?.ganho?.gain.value ?? null;
  r.ganhoDaTransmissao =
    playback.saidas.get(`${peer.id}:transmissao`)?.ganho?.gain.value ?? null;
  ui.marcar("silenciar-participante", true);
  await wait(200);
  r.silenciado = {
    voz: playback.saidas.get(`${peer.id}:voz`)?.ganho?.gain.value,
    persistido: JSON.parse(localStorage.getItem("vertice-volumes"))[peer.name]
      ?.silenciado,
  };
  ui.marcar("silenciar-participante", false);
  ui.definir("volume-voz", 100);
  await wait(200);

  // ---- view modes ----
  r.temTransmissao = state.transmissoes.length > 0;
  const modos = {};
  for (const modo of ["grade", "destaque", "transmissao"]) {
    ui.clicar(`modo-${modo}`);
    await wait(400);
    const card = document.querySelector(".remote-media-card");
    modos[modo] = {
      ativo: state.modo === modo,
      alturaDoVideo: card ? Math.round(card.getBoundingClientRect().height) : 0,
      participantesVisiveis:
        (ui.elemento("grade-de-participantes")?.getBoundingClientRect().height ??
          0) > 0,
    };
  }
  r.modos = modos;

  // ---- preview of the user's own sharing ----
  // The test window has no system focus, so the preview should start
  // paused; the focus event covers the other side of the behavior.
  r.previa = { existe: ui.existe("previa-local"), pausadaSemFoco: ui.existe("previa-pausada") };
  window.dispatchEvent(new Event("focus"));
  await waitFor(() => !ui.existe("previa-pausada"), 20);
  const videoDaPrevia = ui.elemento("previa-local")?.querySelector("video");
  for (let i = 0; i < 20 && !(videoDaPrevia?.videoWidth > 0); i += 1) await wait(250);
  r.previa.comFoco = {
    temImagem: (videoDaPrevia?.videoWidth ?? 0) > 0,
    semSom: videoDaPrevia?.muted,
    aindaCompartilhando: state.screenSharing,
  };

  // leaves it in focus mode with the panel open for the screenshot
  ui.clicar("modo-destaque");
  await wait(300);
  ui.clicar(`volume-${peer.id}`);
  await wait(400);
  return r;
})();
