// Compartilhamento de tela, áudio do sistema e mix-minus.

async function toggleScreen() {
  if (!state.room) return showToast("Entre em uma sala primeiro.");
  if (state.screenSharing) return stopScreen();
  if (state.busy.screen) return;
  state.busy.screen = true;
  try {
    await startScreen();
  } finally {
    state.busy.screen = false;
  }
}

async function startScreen() {
  const choice = bridge
    ? await openSharePicker()
    : { native: true, withSystemAudio: true };
  if (!choice) return;

  let audioLabel = null;
  // Sem a ponte (navegador) a captura sempre traz o áudio da própria chamada.
  let captureExcludesSelf = false;
  if (bridge) {
    const prepared = await bridge.prepareCapture({
      sourceId: choice.sourceId,
      withSystemAudio: choice.withSystemAudio,
      outputId: choice.outputId,
    });
    if (prepared?.error) {
      showToast(`Não preparei o áudio do sistema: ${prepared.error}`);
    }
    audioLabel = prepared?.audioLabel || null;
    captureExcludesSelf = Boolean(prepared?.excludesSelf);
  } else if (navigator.userAgent.includes("Firefox")) {
    showToast(
      "O Firefox não captura o áudio do PC. Use Chrome/Chromium ou o app desktop.",
    );
  }

  let stream;
  try {
    // Trava de segurança: se a captura não responder, avisamos em vez de
    // deixar o botão "pensando" para sempre.
    const limite = new Promise((_resolve, reject) =>
      setTimeout(
        () => reject(new Error("a captura de tela não respondeu")),
        20000,
      ),
    );
    stream = await Promise.race([
      limite,
      navigator.mediaDevices.getDisplayMedia({
        video: bridge
          ? restricoesDeVideo()
          : { ...restricoesDeVideo(), displaySurface: "monitor" },
        // No Windows o áudio vem junto do vídeo (loopback do Electron); no
        // Linux ele é capturado à parte, da source virtual criada pelo app.
        audio: bridge
          ? isWindows && choice.withSystemAudio
          : { systemAudio: "include" },
        preferCurrentTab: false,
        selfBrowserSurface: "exclude",
      }),
    ]);
  } catch (error) {
    if (bridge) await bridge.releaseCapture();
    // Cancelar é comum; qualquer outro motivo o usuário precisa saber.
    console.error("Falha ao iniciar o compartilhamento:", error);
    return showToast(
      error?.name === "NotAllowedError"
        ? "Compartilhamento de tela cancelado."
        : `Não consegui capturar a tela: ${error?.message || error?.name}`,
    );
  }

  state.screenStream = stream;
  const videoTrack = stream.getVideoTracks()[0];
  videoTrack?.addEventListener("ended", stopScreen, { once: true });

  const embeddedAudio = stream.getAudioTracks();
  if (embeddedAudio.length) {
    state.systemAudioStream = new MediaStream(embeddedAudio);
  } else if (audioLabel) {
    state.systemAudioStream = await captureSystemAudio(audioLabel);
  } else {
    state.systemAudioStream = null;
  }

  if (
    state.systemAudioStream &&
    (!captureExcludesSelf || state.protecaoExtra)
  ) {
    state.systemAudioSource = state.systemAudioStream;
    // Primeiro tenta cancelar o próprio som; o portão fica de reserva.
    const cancelado = await tentarMixMinus(state.systemAudioStream);
    state.systemAudioStream = cancelado
      ? startDucking(cancelado)
      : startDucking(state.systemAudioStream);
    state.mixMinusAtivo = Boolean(cancelado);
  }

  state.screenSharing = true;
  await replaceTracks();
  await aplicarQualidadeDeEnvio();
  updatePresence();
  updateControls();
  if (!choice.withSystemAudio)
    showToast("Tela compartilhada, sem áudio do sistema.");
  else if (state.systemAudioStream?.getAudioTracks().length)
    showToast(
      captureExcludesSelf
        ? "Tela e áudio do sistema compartilhados, sem o som da chamada."
        : "Tela e áudio compartilhados; o som do app é cortado para não dar eco.",
    );
  else showToast("Tela compartilhada, mas não achei o áudio do sistema.");
}

function stopScreen() {
  pararMixMinus();
  state.screenStream?.getTracks().forEach((track) => track.stop());
  state.systemAudioStream?.getTracks().forEach((track) => track.stop());
  state.systemAudioSource?.getTracks().forEach((track) => track.stop());
  stopDucking();
  state.screenStream = null;
  state.systemAudioStream = null;
  state.systemAudioSource = null;
  state.screenSharing = false;
  bridge?.releaseCapture();
  replaceTracks();
  updatePresence();
  updateControls();
}

// Os rótulos de dispositivo só existem depois que a permissão de áudio foi
// concedida uma vez; sem isso `enumerateDevices` devolve tudo em branco.

async function unlockDeviceLabels() {
  if (unlockDeviceLabels.done) return;
  unlockDeviceLabels.done = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
  } catch {
    /* sem permissão: seguimos sem rótulos */
  }
}

async function findAudioInput(label) {
  // A source virtual acabou de nascer: o Chromium leva alguns ciclos para vê-la.
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs = devices.filter((device) => device.kind === "audioinput");
    const found = inputs.find((device) => device.label === label);
    if (found) return found;
    if (inputs.some((device) => !device.label)) await unlockDeviceLabels();
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return null;
}

async function captureSystemAudio(label) {
  const device = await findAudioInput(label);
  if (!device) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: device.deviceId },
        channelCount: 2,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
  } catch (error) {
    console.warn("Falha ao capturar o áudio do sistema:", error);
    return null;
  }
}

async function tentarMixMinus(stream) {
  const contexto = contextoDeAudio();
  if (!contexto?.audioWorklet) return null;
  try {
    if (!tentarMixMinus.carregado) {
      await contexto.audioWorklet.addModule("mix-minus.js");
      tentarMixMinus.carregado = true;
    }
    const no = new AudioWorkletNode(contexto, "mix-minus", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 4,
      channelCountMode: "explicit",
      channelInterpretation: "discrete",
    });
    const destino = contexto.createMediaStreamDestination();
    // Canais 0 e 1: o que foi capturado. Canais 2 e 3: o que estamos tocando.
    const juntador = contexto.createChannelMerger(4);
    const separaCaptura = contexto.createChannelSplitter(2);
    const separaReferencia = contexto.createChannelSplitter(2);
    contexto.createMediaStreamSource(stream).connect(separaCaptura);
    playback.master.connect(separaReferencia);
    separaCaptura.connect(juntador, 0, 0);
    separaCaptura.connect(juntador, 1, 1);
    separaReferencia.connect(juntador, 0, 2);
    separaReferencia.connect(juntador, 1, 3);
    juntador.connect(no);
    no.connect(destino);
    mixMinus.juntador = juntador;
    no.port.onmessage = ({ data }) => {
      mixMinus.relatorio = data;
    };
    mixMinus.no = no;
    mixMinus.desde = performance.now();
    return destino.stream;
  } catch (error) {
    console.warn("Mix-minus indisponível:", error);
    return null;
  }
}

function pararMixMinus() {
  try {
    if (mixMinus.juntador) playback.master?.disconnect();
  } catch {
    /* já desconectado */
  }
  if (mixMinus.juntador) {
    playback.master.connect(playback.context.destination);
    if (duck.analisador) playback.master.connect(duck.analisador);
    mixMinus.juntador.disconnect();
    mixMinus.juntador = null;
  }
  mixMinus.no?.disconnect();
  mixMinus.no = null;
  mixMinus.relatorio = null;
}

Object.assign(globalThis, {
  toggleScreen,
  startScreen,
  stopScreen,
  unlockDeviceLabels,
  findAudioInput,
  captureSystemAudio,
  tentarMixMinus,
  pararMixMinus,
});
