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
  await waitFor(() => ui.existe("name-input"), 80);
  ui.definir("name-input", "host");
  ui.clicar("guest-button");
  if (!(await waitFor(() => state.authenticated)))
    return { error: "did not authenticate" };
  if (!(await waitFor(() => ui.elemento("room-PATIO"))))
    return { error: "room did not appear" };
  ui.clicar("room-PATIO");
  if (!(await waitFor(() => state.room))) return { error: "did not join the room" };

  // shares screen + PC sound, so the stream track exists
  ui.clicar("screen-button");
  for (let i = 0; i < 60 && !document.querySelector(".share-source"); i += 1)
    await wait(250);
  if (!document.querySelector(".share-source"))
    return { ...r, error: "picker did not list sources" };
  document.querySelector(".share-source").click();
  await wait(300);
  ui.marcar("with-audio", true);
  // quality chosen before sharing
  ui.definir("resolution", 720);
  ui.definir("frame-rate", 15);
  ui.clicar("confirm-sharing");
  if (!(await waitFor(() => state.screenSharing, 140)))
    return { ...r, error: "did not start sharing" };
  // The dimensions only show up once the first frames go out.
  let video = {};
  for (let i = 0; i < 24; i += 1) {
    video = state.screenStream?.getVideoTracks()[0]?.getSettings() || {};
    if (video.height) break;
    await wait(250);
  }
  r.quality = {
    selected: state.qualidade,
    trackHeight: video.height,
    trackFps: video.frameRate,
    persistedValue: JSON.parse(localStorage.getItem("vertice-qualidade") || "{}"),
  };

  // waits for the other participant to connect and send the tracks
  if (!(await waitFor(() => playback.saidas.size, 320)))
    return { ...r, error: "no participant connected" };
  await wait(1500);
  const peer = [...state.peers.values()][0];
  r.peerConnected = Boolean(peer);
  if (!peer) return r;
  // Tracks whether the participant disappears along the way.
  window.__timeline = [];
  setInterval(
    () =>
      window.__timeline.push(
        `${Math.round(performance.now() / 1000)}s:${state.peers.size}`,
      ),
    2000,
  );
  // With SFU the limit is applied once, when sending to the server — no longer per
  // participant. It shows up on the producer.
  for (let i = 0; i < 20; i += 1) {
    r.quality.maxBandwidth =
      trilhasEnviadas().find((t) => t.type === "screen")?.maxBitrate ?? null;
    if (r.quality.maxBandwidth) break;
    await wait(250);
  }
  // The stream sound bitrate is applied when sending to the SFU; the consumer does
  // not report it back, so this is where it gets verified.
  r.sentSoundBitrate =
    trilhasEnviadas().find((t) => t.type === "screenSound")?.maxBitrate ?? null;
  r.audioChannels = [...playback.saidas.keys()].map((k) => k.split(":")[1]).sort();

  // ---- my microphone (separate config) ----
  // The runner may not have a capture device (or another app may be holding it). The test
  // surface can feed the same microphone path with a tone; the controls then still have a
  // real chain to act on.
  if (state.muted) {
    try {
      await acoes.falarTom(440, 0.2);
      r.syntheticMicrophone = true;
    } catch {}
  }
  ui.clicar("open-audio-settings");
  // The panel is a lazy chunk: wait for it instead of assuming a fixed delay.
  r.audioPanelOpened = await waitFor(() => ui.existe("audio-panel"), 40);
  // Exercises the button both ways: close, then open the microphone again.
  ui.clicar("microphone-button");
  for (let i = 0; i < 40 && !state.muted; i += 1) await wait(100);
  ui.clicar("microphone-button");
  for (let i = 0; i < 60 && state.muted; i += 1) await wait(100);
  r.microphoneOn = !state.muted;
  // The chain applies the compensation of the selected suppressor and the A/B gain
  // scale, so the absolute value is not the slider value. What proves the control works
  // is the ratio between two positions.
  ui.definir("microphone-gain", 150);
  await wait(200);
  const gainAt150 = state.microfone.gain;
  ui.definir("microphone-gain", 50);
  await wait(200);
  const gainAt50 = state.microfone.gain;
  ui.definir("microphone-gain", 150);
  await wait(200);
  r.microphoneGain = { at150: gainAt150, at50: gainAt50 };
  ui.clicar("suppression-off");
  // The change may require recapturing the microphone, which takes much longer
  // than a fixed time; waits for the track to reflect the choice.
  await waitFor(
    () =>
      state.micSource?.getAudioTracks()[0]?.getSettings()?.noiseSuppression ===
      false,
    40,
  );
  r.noiseCancellation = state.micPrefs.noiseSuppression;
  const naTrack = () => state.micSource?.getAudioTracks()[0]?.getSettings() ?? {};
  r.noiseInTrack = naTrack().noiseSuppression;

  // Echo and automatic gain follow the same path: what matters is what the
  // browser applied to the capture, not what the interface checked.
  ui.marcar("echo-cancellation", false);
  await waitFor(() => naTrack().echoCancellation === false, 40);
  r.echoCancellation = state.micPrefs.echoCancellation;
  r.echoInTrack = naTrack().echoCancellation;

  ui.marcar("automatic-gain", false);
  await waitFor(() => naTrack().autoGainControl === false, 40);
  r.automaticGain = state.micPrefs.autoGainControl;
  r.automaticInTrack = naTrack().autoGainControl;

  // And they take effect again when turned back on.
  ui.marcar("echo-cancellation", true);
  await waitFor(() => naTrack().echoCancellation === true, 40);
  r.echoReenabled =
    naTrack().echoCancellation ?? state.micPrefs.echoCancellation;

  // ---- volume geral ----
  ui.definir("master-volume", 50);
  await wait(150);
  r.masterVolume = playback.master?.gain.value ?? null;

  // ---- headphones: mutes the voices and closes the microphone ----
  // The master volume stays up on purpose: the app's own notifications still
  // need to be heard (that is how the person knows they went deaf).
  ui.clicar("deafen-button");
  await wait(700);
  r.deafened = {
    voicesGain: playback.vozes?.gain.value,
    masterGain: playback.master?.gain.value,
    microphoneMuted: state.muted,
  };
  ui.clicar("deafen-button");
  await wait(900);
  r.backFromDeafness = {
    voicesGain: playback.vozes?.gain.value,
    microphoneReturned: !state.muted,
  };

  // ---- volume por participante ----
  r.diagnostico = {
    peers: state.peers.size,
    timeline: window.__timeline,
    cartoes: document.querySelectorAll(".participant").length,
  };
  r.volumeButtonExists = ui.existe(`open-volume-${peer.id}`);
  ui.clicar(`open-volume-${peer.id}`);
  r.volumePanelOpened = await waitFor(() => ui.existe("volume-panel"), 40);
  r.streamSliderVisible = ui.existe("stream-volume");
  ui.definir("voice-volume", 0);
  ui.definir("stream-volume", 150);
  await wait(300);
  r.voiceGain = playback.saidas.get(`${peer.id}:voice`)?.gain?.gain.value ?? null;
  r.streamGain =
    playback.saidas.get(`${peer.id}:stream`)?.gain?.gain.value ?? null;
  ui.marcar("mute-participant", true);
  await wait(200);
  r.mutedPerson = {
    voice: playback.saidas.get(`${peer.id}:voice`)?.gain?.gain.value,
    // Persisted keys keep the original names (`silenciado`), even though the wire
    // and the interface are English.
    persisted: JSON.parse(localStorage.getItem("vertice-volumes"))[peer.name]
      ?.silenciado,
  };
  ui.marcar("mute-participant", false);
  ui.definir("voice-volume", 100);
  await wait(200);

  // ---- view modes ----
  r.hasStream = state.transmissoes.length > 0;
  const modes = {};
  for (const modo of ["grid", "spotlight", "stream"]) {
    ui.clicar(`mode-${modo}`);
    await wait(400);
    const card = document.querySelector(".remote-media-card");
    modes[modo] = {
      ativo: state.modo === modo,
      videoHeight: card ? Math.round(card.getBoundingClientRect().height) : 0,
      participantesVisiveis:
        (ui.elemento("participants-grid")?.getBoundingClientRect().height ??
          0) > 0,
    };
  }
  r.modes = modes;

  // ---- preview of the user's own sharing ----
  // The test window has no system focus, so the preview should start
  // paused; the focus event covers the other side of the behavior.
  r.preview = { existe: ui.existe("local-preview"), pausadaSemFoco: ui.existe("paused-preview") };
  window.dispatchEvent(new Event("focus"));
  await waitFor(() => !ui.existe("paused-preview"), 20);
  const previewVideo = ui.elemento("local-preview")?.querySelector("video");
  for (let i = 0; i < 20 && !(previewVideo?.videoWidth > 0); i += 1) await wait(250);
  r.preview.comFoco = {
    hasImage: (previewVideo?.videoWidth ?? 0) > 0,
    semSom: previewVideo?.muted,
    aindaCompartilhando: state.screenSharing,
  };

  // leaves it in focus mode with the panel open for the screenshot
  ui.clicar("mode-spotlight");
  await wait(300);
  ui.clicar(`volume-${peer.id}`);
  await waitFor(() => ui.existe("volume-panel"), 40);
  return r;
})();
