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
  const steps = [];

  try {
    await waitFor(() => ui.existe("name-input"), 80);
    ui.definir("name-input", "listener");
    ui.clicar("guest-button");
    if (!(await waitFor(() => state.authenticated))) return { steps, error: "did not authenticate" };
    steps.push("autenticou");

    await waitFor(() => ui.elemento("room-PATIO"));
    ui.clicar("room-PATIO");
    if (!(await waitFor(() => state.room))) return { steps, error: "did not join the room" };
    steps.push("joined the room");

    if (!(await waitFor(() => state.peers.size > 0, 160)))
      return { steps, error: "nobody else in the room" };
    // The peers map is rebuilt on every read: keep reading it instead of holding a snapshot
    // taken before the host starts sending.
    const peerNow = () => [...state.peers.values()][0];
    const trilhasDoFluxo = () => peerNow()?.remoteStream?.getTracks() ?? [];

    // This client may enter while the host is still choosing what to share. Measuring before
    // any remote media exists would take a stream that is still changing; the first track
    // also proves that the host's offer is already up. It may be audio or video: scripts
    // that share only the screen and others that publish only the microphone use the same
    // measurement.
    if (
      !(await waitFor(
        () =>
          peerNow()?.connection?.connectionState === "connected" &&
          trilhasDoFluxo().length > 0,
        240,
      ))
    )
      return { steps, error: "the host did not send anything" };

    // The listener opens the microphone: with SFU, a closed microphone does not produce a
    // track none, and without it the other side would have no voice channel to control. (In
    // the old mesh there was a silent trail left, and the tests relied on this artifact.)
    const audioOnly = new URLSearchParams(location.search).has("audio-only");
    if (!audioOnly) await acoes.falarTom(660, 0.2);
    // And publishes a tone as system sound: gives the other side a channel of actual
    // transmission for the controls to act upon. Not in the browser there is system capture,
    // so the tone plays this role.
    if (!audioOnly) await acoes.transmitirTomComoSistema(520, 0.25);

    // `peer.trilhas` only says which channels were negotiated: it appears with the local
    // offer, before any media arrives. The person who proves that the other side is sending
    // something is the remote stream from the app.
    await waitFor(
      () => trilhasDoFluxo().some((track) => track.kind === "audio"),
      120,
    );

    const peer = peerNow();
    const remoto = peer?.remoteStream ?? null;
    const audioChannels =
      peer?.connection
        ?.getTransceivers()
        .filter((item) => item.receiver.track?.kind === "audio") ?? [];
    const screenSound = audioChannels[1]?.receiver.track ?? null;

    const out = {
      steps,
      peers: state.peers.size,
      peerName: peer?.name ?? null,
      connection: peer?.connection?.connectionState ?? null,
      tracksRecebidas: remoto ? remoto.getTracks().map((t) => t.kind) : [],
      trilhasRecebidas: [...(peer?.trilhas ?? [])].sort(),
      parametros: audioChannels.map((item) => ({
        tipo: item.receiver.track.kind,
        state: item.receiver.track.readyState,
        mid: item.mid,
      })),
      videoPanel: Boolean(document.querySelector(".remote-media-card")),
    };

    // The sound measurement is done in the app's own graph, after the gains: it is the that
    // the person would actually hear.
    const ctx = playback.context;
    await ctx.resume();
    const medidor = ctx.createAnalyser();
    medidor.fftSize = 8192;
    playback.master.connect(medidor);
    const wave = new Float32Array(medidor.fftSize);
    const espectro = new Float32Array(medidor.frequencyBinCount);
    const resolucao = ctx.sampleRate / medidor.fftSize;
    const centroSistema = Math.round(440 / resolucao);
    let peak = 0;
    let somDoSistema = -Infinity;
    for (let i = 0; i < 60; i += 1) {
      await wait(50);
      medidor.getFloatTimeDomainData(wave);
      for (const v of wave) peak = Math.max(peak, Math.abs(v));
      medidor.getFloatFrequencyData(espectro);
      for (let bin = centroSistema - 2; bin <= centroSistema + 2; bin += 1)
        somDoSistema = Math.max(somDoSistema, espectro[bin]);
    }
    out.measuredChannels = [...playback.saidas.keys()].map((k) => k.split(":")[1]).sort();
    out.receivedPeak = Number(peak.toFixed(4));
    out.somDoSistema_dB = Number(somDoSistema.toFixed(1));
    out.heardHost = audioOnly ? somDoSistema > -55 : peak > 0.01;

    // Transmission may take time to render: it waits for the card before measuring.
    await waitFor(() => document.querySelector(".remote-media-card"), 40);
    const videoReceived = remoto?.getVideoTracks()[0];
    out.diagnosticoDoVideo = {
      cartao: Boolean(document.querySelector(".remote-media-card")),
      trackMuda: videoReceived?.muted,
      trackViva: videoReceived?.readyState,
      peerCompartilhando: peer?.screenSharing,
    };

    // Stereo and rate are parameters of the negotiated codec, no longer patch of SDP.
    const screenSoundConfig = screenSound?.getSettings();
    out.streamAudio = {
      chegou: Boolean(screenSound && screenSound.readyState === "live"),
      stereo: screenSoundConfig?.channelCount === 2,
      taxa: screenSoundConfig?.sampleRate
        ? String(screenSoundConfig.sampleRate)
        : null,
    };

    // The remote audio has to come out ONLY through the graph: a <video> with sound would play
    // the Same thing again, outside the volume controls.
    out.videoWithoutOwnSound = [
      ...document.querySelectorAll(".remote-media-card video"),
    ].every((video) => video.muted === true);

    // Viewing modes, measured by the space each one gives to the video.
    out.modes = {};
    for (const modo of ["grid", "spotlight", "stream"]) {
      ui.clicar(`mode-${modo}`);
      await wait(500);
      const cartao = document.querySelector(".remote-media-card");
      const grade = ui.elemento("participants-grid");
      out.modes[modo] = {
        ativo: state.modo === modo,
        videoHeight: cartao ? Math.round(cartao.getBoundingClientRect().height) : 0,
        participantsHeight: grade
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
    out.hasStream = state.transmissoes.length > 0;
    out.fullscreenButton = transmitindo ? ui.existe(`fullscreen-${transmitindo}`) : false;
    out.streamVolumeButton = transmitindo
      ? ui.existe(`volume-${transmitindo}`)
      : false;

    // Leave it highlighted for the screenshot.
    ui.clicar("mode-spotlight");
    await wait(400);

    if (window.VERTICE_HOLD_MS) await wait(Number(window.VERTICE_HOLD_MS));
    return out;
  } catch (failure) {
    return { steps, error: String(failure?.message || failure) };
  }
})();
