// What the second participant receives, measured in their client.
//
// With SFU there is no connection per person: what arrives are trails labeled by the media
// server. So here we measure what the app actually has in its hands — the tracks, the audio
// graph and what's on the screen — not the inside of a RTCPeerConnection, which no longer
// exists.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (condicao, tentativas = 80) => {
    for (let i = 0; i < tentativas; i += 1) {
      if (condicao()) return true;
      await wait(250);
    }
    return false;
  };
  const passos = [];

  try {
    ui.definir("entrada-nome", "ouvinte");
    ui.clicar("botao-visitante");
    if (!(await waitFor(() => state.authenticated))) return { passos, erro: "did not authenticate" };
    passos.push("autenticou");

    await waitFor(() => ui.elemento("sala-PATIO"));
    ui.clicar("sala-PATIO");
    if (!(await waitFor(() => state.room))) return { passos, erro: "did not join the room" };
    passos.push("joined the room");

    if (!(await waitFor(() => state.peers.size > 0, 120)))
      return { passos, erro: "nobody else in the room" };
    // The listener opens the microphone: with SFU, a closed microphone does not produce a
    // track none, and without it the other side would have no voice channel to control. (In
    // the old mesh there was a silent trail left, and the tests relied on this artifact.)
    const audioOnly = new URLSearchParams(location.search).has("audio-only");
    if (!audioOnly) await acoes.falarTom(660, 0.2);
    // And publishes a tone as system sound: gives the other side a channel of actual
    // transmission for the controls to act upon. Not in the browser there is system capture,
    // so the tone plays this role.
    if (!audioOnly) await acoes.transmitirTomComoSistema(520, 0.25);

    const peer = [...state.peers.values()][0];

    // `peer.trilhas` only says which channels were negotiated: it appears with the local
    // offer, before any media arrives. Waiting for him made the measurement came out before
    // the connection went up, and the report said "nothing received" with the sound already
    // playing. The person who proves that the other side is sending something is the remote
    // stream from the app.
    const trilhasDoFluxo = () => peer?.remoteStream?.getTracks() ?? [];
    await waitFor(
      () =>
        peer?.connection?.connectionState === "connected" &&
        trilhasDoFluxo().some((track) => track.kind === "audio"),
      120,
    );
    // The screen arrives a moment after the audio.
    await waitFor(
      () => trilhasDoFluxo().some((track) => track.kind === "video"),
      40,
    );

    const remoto = peer?.remoteStream ?? null;
    const canaisDeAudio =
      peer?.connection
        ?.getTransceivers()
        .filter((item) => item.receiver.track?.kind === "audio") ?? [];
    const somDaTela = canaisDeAudio[1]?.receiver.track ?? null;

    const out = {
      passos,
      peers: state.peers.size,
      nomeDoPeer: peer?.name ?? null,
      conexao: peer?.connection?.connectionState ?? null,
      tracksRecebidas: remoto ? remoto.getTracks().map((t) => t.kind) : [],
      trilhasRecebidas: [...(peer?.trilhas ?? [])].sort(),
      parametros: canaisDeAudio.map((item) => ({
        tipo: item.receiver.track.kind,
        estado: item.receiver.track.readyState,
        mid: item.mid,
      })),
      painelDeVideo: Boolean(document.querySelector(".remote-media-card")),
    };

    // The sound measurement is done in the app's own graph, after the gains: it is the that
    // the person would actually hear.
    const ctx = playback.context;
    await ctx.resume();
    const medidor = ctx.createAnalyser();
    medidor.fftSize = 8192;
    playback.master.connect(medidor);
    const onda = new Float32Array(medidor.fftSize);
    const espectro = new Float32Array(medidor.frequencyBinCount);
    const resolucao = ctx.sampleRate / medidor.fftSize;
    const centroSistema = Math.round(440 / resolucao);
    let pico = 0;
    let somDoSistema = -Infinity;
    for (let i = 0; i < 60; i += 1) {
      await wait(50);
      medidor.getFloatTimeDomainData(onda);
      for (const v of onda) pico = Math.max(pico, Math.abs(v));
      medidor.getFloatFrequencyData(espectro);
      for (let bin = centroSistema - 2; bin <= centroSistema + 2; bin += 1)
        somDoSistema = Math.max(somDoSistema, espectro[bin]);
    }
    out.canaisMedidos = [...playback.saidas.keys()].map((k) => k.split(":")[1]).sort();
    out.picoRecebido = Number(pico.toFixed(4));
    out.somDoSistema_dB = Number(somDoSistema.toFixed(1));
    out.ouviuOAnfitriao = audioOnly ? somDoSistema > -55 : pico > 0.01;

    // Transmission may take time to render: it waits for the card before measuring.
    await waitFor(() => document.querySelector(".remote-media-card"), 40);
    const videoRecebido = remoto?.getVideoTracks()[0];
    out.diagnosticoDoVideo = {
      cartao: Boolean(document.querySelector(".remote-media-card")),
      trackMuda: videoRecebido?.muted,
      trackViva: videoRecebido?.readyState,
      peerCompartilhando: peer?.screenSharing,
    };

    // Stereo and rate are parameters of the negotiated codec, no longer patch of SDP.
    const configuracaoSomDaTela = somDaTela?.getSettings();
    out.audioDaTransmissao = {
      chegou: Boolean(somDaTela && somDaTela.readyState === "live"),
      estereo: configuracaoSomDaTela?.channelCount === 2,
      taxa: configuracaoSomDaTela?.sampleRate
        ? String(configuracaoSomDaTela.sampleRate)
        : null,
    };

    // The remote audio has to come out ONLY through the graph: a <video> with sound would play
    // the Same thing again, outside the volume controls.
    out.videoSemSomProprio = [
      ...document.querySelectorAll(".remote-media-card video"),
    ].every((video) => video.muted === true);

    // Viewing modes, measured by the space each one gives to the video.
    out.modos = {};
    for (const modo of ["grade", "destaque", "transmissao"]) {
      ui.clicar(`modo-${modo}`);
      await wait(500);
      const cartao = document.querySelector(".remote-media-card");
      const grade = ui.elemento("grade-de-participantes");
      out.modos[modo] = {
        ativo: state.modo === modo,
        alturaDoVideo: cartao ? Math.round(cartao.getBoundingClientRect().height) : 0,
        alturaDosParticipantes: grade
          ? Math.round(grade.getBoundingClientRect().height)
          : 0,
        // The grid always exists; the one who hides it is the CSS, so what counts is the
        // occupied height.
        participantesVisiveis: Boolean(
          grade && grade.getBoundingClientRect().height > 0,
        ),
      };
    }

    const transmitindo = state.transmissoes[0] || null;
    out.temTransmissao = state.transmissoes.length > 0;
    out.botaoTelaCheia = transmitindo ? ui.existe(`tela-cheia-${transmitindo}`) : false;
    out.botaoVolumeDaTransmissao = transmitindo
      ? ui.existe(`volume-${transmitindo}`)
      : false;

    // Leave it highlighted for the screenshot.
    ui.clicar("modo-destaque");
    await wait(400);

    if (window.VERTICE_HOLD_MS) await wait(Number(window.VERTICE_HOLD_MS));
    return out;
  } catch (failure) {
    return { passos, erro: String(failure?.message || failure) };
  }
})();
