// Domínio de áudio: captura, processamento local, volume, microfone e playback.
const playback = { context: null, master: null, saidas: new Map() };
function lerPreferenciasDoMicrofone() {
  const padrao = {
    noiseSuppression: true,
    echoCancellation: true,
    autoGainControl: true,
  };
  try {
    return {
      ...padrao,
      ...JSON.parse(localStorage.getItem("vertice-microfone") || "{}"),
    };
  } catch {
    return padrao;
  }
}

function lerVolumes() {
  try {
    return JSON.parse(localStorage.getItem("vertice-volumes") || "{}");
  } catch {
    return {};
  }
}

function salvarVolumes() {
  try {
    localStorage.setItem("vertice-volumes", JSON.stringify(state.volumes));
    localStorage.setItem("vertice-volume-geral", String(state.masterVolume));
  } catch {
    /* modo privado: os volumes valem só para esta sessão */
  }
}

// Guardado por nome, não por id: o id muda a cada conexão.

function volumesDe(nome) {
  const chave = String(nome || "participante");
  state.volumes[chave] ||= { voz: 1, transmissao: 1, silenciado: false };
  return state.volumes[chave];
}

function contextoDeAudio() {
  if (!playback.context) {
    try {
      playback.context = new AudioContext();
      playback.master = playback.context.createGain();
      playback.master.gain.value = state.masterVolume;
      playback.master.connect(playback.context.destination);
    } catch (error) {
      console.warn("Sem Web Audio; volumes ficam limitados:", error);
      playback.context = null;
    }
  }
  if (playback.context?.state === "suspended")
    playback.context.resume().catch(() => undefined);
  return playback.context;
}

function conectarAudioRemoto(peer, track, tipo) {
  const chave = `${peer.id}:${tipo}`;
  const stream = new MediaStream([track]);
  let saida = playback.saidas.get(chave);
  if (!saida) {
    const element = document.createElement("audio");
    element.dataset.peer = peer.id;
    element.dataset.tipo = tipo;
    element.autoplay = true;
    element.playsInline = true;
    document.body.append(element);
    saida = { element, ganho: null, fonte: null, peerId: peer.id, tipo };
    playback.saidas.set(chave, saida);
  }
  // O elemento continua existindo mesmo quando o som sai pelo Web Audio: o
  // Chromium só mantém a track remota fluindo se ela estiver anexada a um.
  saida.element.srcObject = stream;
  const contexto = contextoDeAudio();
  if (contexto) {
    try {
      saida.fonte?.disconnect();
      saida.fonte = contexto.createMediaStreamSource(stream);
      saida.ganho ||= contexto.createGain();
      saida.fonte.connect(saida.ganho).connect(playback.master);
      saida.element.muted = true;
    } catch (error) {
      console.warn("Reprodução pelo elemento de áudio:", error);
      saida.ganho = null;
      saida.element.muted = false;
    }
  }
  aplicarVolume(peer.id, tipo);
  saida.element
    .play()
    .catch(() => showToast("Clique na tela para liberar o áudio recebido."));
}

function aplicarVolume(peerId, tipo) {
  const saida = playback.saidas.get(`${peerId}:${tipo}`);
  if (!saida) return;
  const peer = state.peers.get(peerId);
  const ajustes = volumesDe(peer?.name);
  const valor = ajustes.silenciado ? 0 : Number(ajustes[tipo] ?? 1);
  if (saida.ganho) saida.ganho.gain.value = valor;
  // Sem Web Audio o elemento não passa de 100%.
  else saida.element.volume = Math.min(1, valor);
}

function aplicarVolumesDoPeer(peerId) {
  aplicarVolume(peerId, "voz");
  aplicarVolume(peerId, "transmissao");
}

function aplicarSurdez() {
  if (playback.master)
    playback.master.gain.value = state.deafened ? 0 : state.masterVolume;
  // Sem Web Audio o silêncio tem que ir no próprio elemento.
  playback.saidas.forEach((saida) => {
    if (!saida.ganho) saida.element.muted = state.deafened;
  });
}

async function alternarSurdez() {
  state.deafened = !state.deafened;
  if (state.deafened) {
    state.micAntesDaSurdez = state.muted;
    // Igual ao Discord: ficar surdo também fecha o microfone.
    if (!state.muted) await toggleMicrophone();
  }
  aplicarSurdez();
  if (!state.deafened && state.micAntesDaSurdez === false && state.muted)
    await toggleMicrophone();
  updatePresence();
  updateControls();
}

function definirVolumeGeral(valor) {
  state.masterVolume = valor;
  if (playback.master && !state.deafened) playback.master.gain.value = valor;
  else
    playback.saidas.forEach((_saida, chave) =>
      aplicarVolume(chave.split(":")[0], chave.split(":")[1]),
    );
  elements.masterVolumeValue.textContent = `${Math.round(valor * 100)}%`;
  salvarVolumes();
}

function removerAudioRemoto(peerId) {
  for (const tipo of ["voz", "transmissao"]) {
    const chave = `${peerId}:${tipo}`;
    const saida = playback.saidas.get(chave);
    if (!saida) continue;
    saida.fonte?.disconnect();
    saida.ganho?.disconnect();
    saida.element.srcObject = null;
    saida.element.remove();
    playback.saidas.delete(chave);
  }
}

function temAudioDeTransmissao(peerId) {
  return playback.saidas.has(`${peerId}:transmissao`);
}

async function toggleMicrophone() {
  if (!state.room) return showToast("Entre em uma sala primeiro.");
  if (state.busy.mic) return;
  state.busy.mic = true;
  try {
    await switchMicrophone();
  } finally {
    state.busy.mic = false;
  }
}

// O ganho entra depois da captura: mexer no slider vale na hora, sem
// renegociar nada com os outros participantes.
const microfone = {
  ganho: null,
  portao: null,
  destino: null,
  analisador: null,
  buffer: null,
  timer: null,
  ultimoSom: 0,
  nivel: 0,
};

function aplicarGanhoDoMicrofone(stream) {
  const contexto = contextoDeAudio();
  if (!contexto) return stream;
  try {
    const fonte = contexto.createMediaStreamSource(stream);
    microfone.ganho = contexto.createGain();
    microfone.ganho.gain.value = state.micGain;
    // O portão fica depois do ganho: o que você ouve no medidor é o mesmo
    // sinal que decide abrir ou fechar.
    microfone.portao = contexto.createGain();
    microfone.portao.gain.value = state.micThreshold > 0 ? 0 : 1;
    microfone.analisador = contexto.createAnalyser();
    microfone.analisador.fftSize = 1024;
    microfone.buffer = new Float32Array(microfone.analisador.fftSize);
    microfone.destino = contexto.createMediaStreamDestination();
    fonte.connect(microfone.ganho);
    microfone.ganho.connect(microfone.analisador);
    microfone.ganho.connect(microfone.portao).connect(microfone.destino);
    clearInterval(microfone.timer);
    microfone.timer = setInterval(atualizarPortaoDoMicrofone, 60);
    return microfone.destino.stream;
  } catch (error) {
    console.warn("Microfone sem ajuste de ganho:", error);
    microfone.ganho = null;
    microfone.portao = null;
    return stream;
  }
}

// Sensibilidade: abaixo do limiar o microfone não sai daqui. Abre rápido para
// não cortar o começo da fala e fecha devagar para não picotar entre sílabas.

function atualizarPortaoDoMicrofone() {
  if (!microfone.analisador || !microfone.portao) return;
  microfone.analisador.getFloatTimeDomainData(microfone.buffer);
  let pico = 0;
  for (const valor of microfone.buffer) pico = Math.max(pico, Math.abs(valor));
  microfone.nivel = pico;
  if (state.micThreshold <= 0) {
    microfone.portao.gain.value = 1;
    return;
  }
  if (pico >= state.micThreshold) microfone.ultimoSom = performance.now();
  const aberto = performance.now() - microfone.ultimoSom < 450;
  microfone.portao.gain.setTargetAtTime(
    aberto ? 1 : 0,
    playback.context.currentTime,
    aberto ? 0.01 : 0.12,
  );
}

function encerrarMicrofone() {
  clearInterval(microfone.timer);
  microfone.timer = null;
  microfone.analisador = null;
  microfone.portao = null;
  microfone.ganho = null;
  microfone.nivel = 0;
}

function definirSensibilidade(valor) {
  state.micThreshold = valor;
  elements.micSensitivityValue.textContent = valor
    ? `${Math.round(valor * 100)}%`
    : "sempre aberto";
  try {
    localStorage.setItem("vertice-sensibilidade", String(valor));
  } catch {
    /* sem persistência no modo privado */
  }
}

// Medidor só roda com o painel aberto: não faz sentido gastar quadro à toa.

function acompanharNivelDoMicrofone() {
  clearInterval(acompanharNivelDoMicrofone.timer);
  if (elements.audioPanel.hidden) return;
  acompanharNivelDoMicrofone.timer = setInterval(() => {
    const porcento = Math.min(100, Math.round(microfone.nivel * 140));
    elements.micLevel.style.width = `${porcento}%`;
    elements.micLevel.classList.toggle(
      "passando",
      state.micThreshold <= 0 || microfone.nivel >= state.micThreshold,
    );
  }, 90);
}

// Trocar o processamento sem largar o microfone: o applyConstraints resolve
// na maioria dos casos; se o navegador recusar, recapturamos a track.

async function aplicarPreferenciasDoMicrofone() {
  try {
    localStorage.setItem("vertice-microfone", JSON.stringify(state.micPrefs));
  } catch {
    /* sem persistência no modo privado */
  }
  const track = state.micSource?.getAudioTracks()[0];
  if (!track) return;
  try {
    await track.applyConstraints({ ...state.micPrefs, channelCount: 1 });
    // O navegador às vezes aceita a mudança e não aplica: confere no
    // resultado em vez de confiar, senão a opção vira enfeite.
    const aplicado = track.getSettings();
    const valeu = Object.entries(state.micPrefs).every(
      ([chave, valor]) =>
        aplicado[chave] === undefined || aplicado[chave] === valor,
    );
    if (valeu) return;
    console.warn("Ajuste não aceito na track; recapturando o microfone.");
  } catch (error) {
    console.warn(
      "Recapturando o microfone para trocar o processamento:",
      error,
    );
  }
  try {
    // A captura antiga precisa fechar ANTES: com o dispositivo ainda aberto, o
    // Chromium devolve uma track ligada à fonte já existente e o processamento
    // continua o mesmo — o botão virava enfeite.
    state.micSource?.getTracks().forEach((item) => item.stop());
    state.micStream?.getTracks().forEach((item) => item.stop());
    encerrarMicrofone();
    const novo = await navigator.mediaDevices.getUserMedia({
      audio: { ...state.micPrefs, channelCount: 1 },
    });
    state.micSource = novo;
    state.micStream = aplicarGanhoDoMicrofone(novo);
    await replaceTracks();
  } catch (error) {
    showToast("Não consegui aplicar o ajuste do microfone.");
    console.error(error);
  }
}

function definirGanhoDoMicrofone(valor) {
  state.micGain = valor;
  if (microfone.ganho) microfone.ganho.gain.value = valor;
  elements.micGainValue.textContent = `${Math.round(valor * 100)}%`;
  try {
    localStorage.setItem("vertice-ganho-microfone", String(valor));
  } catch {
    /* sem persistência no modo privado */
  }
}

async function switchMicrophone() {
  if (state.muted) {
    try {
      state.micSource = await navigator.mediaDevices.getUserMedia({
        audio: { ...state.micPrefs, channelCount: 1 },
      });
      state.micStream = aplicarGanhoDoMicrofone(state.micSource);
      state.muted = false;
      await replaceTracks();
      updatePresence();
      updateControls();
      showToast("Microfone ligado com cancelamento de eco.");
    } catch {
      showToast("Permita o acesso ao microfone para falar.");
    }
  } else {
    state.micStream?.getTracks().forEach((track) => track.stop());
    state.micSource?.getTracks().forEach((track) => track.stop());
    encerrarMicrofone();
    state.micStream = null;
    state.micSource = null;
    state.muted = true;
    await replaceTracks();
    updatePresence();
    updateControls();
  }
}

const duck = {
  gain: null,
  analisador: null,
  buffer: null,
  timer: null,
  ultimoSom: 0,
};

const mixMinus = { no: null, relatorio: null, desde: 0 };

function startDucking(stream) {
  const contexto = contextoDeAudio();
  if (!contexto) return stream;
  try {
    duck.gain = contexto.createGain();
    const destino = contexto.createMediaStreamDestination();
    contexto
      .createMediaStreamSource(stream)
      .connect(duck.gain)
      .connect(destino);

    // O medidor escuta a SAÍDA do app — exatamente o sinal que vaza para o
    // loopback do sistema. Medir cada participante em separado não funciona:
    // uma segunda fonte Web Audio para a mesma track remota devolve silêncio
    // no Chromium, e o portão ficava aberto para sempre.
    duck.analisador = contexto.createAnalyser();
    duck.analisador.fftSize = 512;
    duck.buffer = new Float32Array(duck.analisador.fftSize);
    playback.master.connect(duck.analisador);

    clearInterval(duck.timer);
    duck.timer = setInterval(updateDucking, 90);
    return destino.stream;
  } catch (error) {
    console.warn("Sem proteção contra eco:", error);
    stopDucking();
    return stream;
  }
}

function updateDucking() {
  if (!duck.gain || !duck.analisador) return;
  duck.analisador.getFloatTimeDomainData(duck.buffer);
  let pico = 0;
  for (const valor of duck.buffer) pico = Math.max(pico, Math.abs(valor));
  // Com o mix-minus funcionando bem, deixa o som passar: o que o app toca já
  // foi subtraído, e fechar cortaria a música à toa.
  const cancelamentoBom =
    state.mixMinusAtivo && Boolean(mixMinus.relatorio?.confiavel);
  const saindoSom = pico > 0.01;
  if (saindoSom) duck.ultimoSom = performance.now();
  const segurando = performance.now() - duck.ultimoSom < 400;
  const agindo = saindoSom || segurando;
  // Com o cancelador confiável sobra pouca coisa para vazar, então basta uma
  // atenuação leve — a música compartilhada continua audível. Sem ele, fecha
  // de vez: só abaixar deixaria a realimentação crescer.
  const alvo = agindo ? (cancelamentoBom ? 0.25 : 0) : 1;
  duck.gain.gain.setTargetAtTime(
    alvo,
    playback.context.currentTime,
    alvo === 0 ? 0.01 : 0.2,
  );
}

function stopDucking() {
  clearInterval(duck.timer);
  duck.timer = null;
  if (duck.analisador) {
    try {
      playback.master?.disconnect(duck.analisador);
    } catch {
      /* já desconectado */
    }
  }
  duck.analisador = null;
  duck.gain = null;
}

// Mostra, em texto, o que a última captura de áudio do sistema espelhou e o
// que ignorou. É por aqui que se descobre se algum som do próprio app vazou.

async function mostrarDiagnosticoDeAudio() {
  if (!bridge?.listAudioOutputs) {
    elements.audioDiagnostico.textContent =
      "No navegador, o áudio compartilhado é o que o seletor do Chrome entregar.";
    return;
  }
  const info = await bridge.listAudioOutputs();
  const d = info?.diagnostico;
  if (!d || d.modo === "portao") {
    elements.audioDiagnostico.textContent =
      "Modo portão: o som do app é cortado enquanto ele toca.";
    return;
  }
  if (d.modo === "desconhecido") {
    elements.audioDiagnostico.textContent =
      "Compartilhe uma vez para ver o que entra e o que fica de fora.";
    return;
  }
  elements.audioDiagnostico.textContent = `Entra na transmissão: ${d.espelhados?.join(", ") || "nada tocando"} · fica de fora (som do app): ${d.ignorados?.join(", ") || "nada"}`;
}

// ---- painéis flutuantes ----

function posicionarPainel(painel, ancora) {
  const alvo = ancora.getBoundingClientRect();
  painel.hidden = false;
  const caixa = painel.getBoundingClientRect();
  const margem = 12;
  const esquerda = Math.min(
    Math.max(margem, alvo.left + alvo.width / 2 - caixa.width / 2),
    window.innerWidth - caixa.width - margem,
  );
  // Abre para cima quando não há espaço embaixo.
  const abaixo = alvo.bottom + 8;
  const topo =
    abaixo + caixa.height + margem > window.innerHeight
      ? Math.max(margem, alvo.top - caixa.height - 8)
      : abaixo;
  painel.style.left = `${Math.round(esquerda)}px`;
  painel.style.top = `${Math.round(topo)}px`;
}

function fecharPaineis() {
  elements.audioPanel.hidden = true;
  clearInterval(acompanharNivelDoMicrofone.timer);
  elements.volumePanel.hidden = true;
  elements.audioSettingsButton.setAttribute("aria-expanded", "false");
  state.volumePanelFor = null;
}

function abrirPainelDeAudio() {
  const aberto = !elements.audioPanel.hidden;
  fecharPaineis();
  if (aberto) return;
  elements.micGain.value = Math.round(state.micGain * 100);
  elements.micGainValue.textContent = `${Math.round(state.micGain * 100)}%`;
  elements.masterVolume.value = Math.round(state.masterVolume * 100);
  elements.masterVolumeValue.textContent = `${Math.round(state.masterVolume * 100)}%`;
  elements.micSensitivity.value = Math.round(state.micThreshold * 100);
  definirSensibilidade(state.micThreshold);
  elements.feedbackGuard.checked = state.protecaoExtra;
  mostrarDiagnosticoDeAudio();
  elements.noiseSuppression.checked = state.micPrefs.noiseSuppression;
  elements.echoCancellation.checked = state.micPrefs.echoCancellation;
  elements.autoGainControl.checked = state.micPrefs.autoGainControl;
  posicionarPainel(elements.audioPanel, elements.audioSettingsButton);
  elements.audioSettingsButton.setAttribute("aria-expanded", "true");
  acompanharNivelDoMicrofone();
  elements.micGain.focus();
}

function abrirPainelDeVolume(peerId, ancora) {
  const peer = state.peers.get(peerId);
  if (!peer) return;
  const jaAberto =
    state.volumePanelFor === peerId && !elements.volumePanel.hidden;
  fecharPaineis();
  if (jaAberto) return;
  state.volumePanelFor = peerId;
  const ajustes = volumesDe(peer.name);
  elements.volumePanelName.textContent = peer.name || "participante";
  elements.volumeVoice.value = Math.round((ajustes.voz ?? 1) * 100);
  elements.volumeStream.value = Math.round((ajustes.transmissao ?? 1) * 100);
  elements.volumeMute.checked = Boolean(ajustes.silenciado);
  elements.volumeStreamField.hidden = !temAudioDeTransmissao(peerId);
  atualizarRotulosDeVolume();
  posicionarPainel(elements.volumePanel, ancora);
  elements.volumeVoice.focus();
}

function atualizarRotulosDeVolume() {
  elements.volumeVoiceValue.textContent = `${elements.volumeVoice.value}%`;
  elements.volumeStreamValue.textContent = `${elements.volumeStream.value}%`;
}

function ajustarVolumeDoPeer() {
  const peer = state.peers.get(state.volumePanelFor);
  if (!peer) return;
  const ajustes = volumesDe(peer.name);
  ajustes.voz = Number(elements.volumeVoice.value) / 100;
  ajustes.transmissao = Number(elements.volumeStream.value) / 100;
  ajustes.silenciado = elements.volumeMute.checked;
  atualizarRotulosDeVolume();
  aplicarVolumesDoPeer(peer.id);
  salvarVolumes();
  renderParticipants();
}

// ---- modos de visualização ----

function unlockRemoteAudio() {
  if (playback.context?.state === "suspended")
    playback.context.resume().catch(() => undefined);
  document
    .querySelectorAll("audio[data-peer]")
    .forEach((audio) => audio.play().catch(() => undefined));
}

// Quem decide se há transmissão é a presença, não a track.
//
// A track de vídeo fica "muda" toda vez que a tela do outro lado para de
// mudar — é o comportamento normal de uma captura de tela parada. Reagir a
// isso fazia o painel piscar, e um `unmute` atrasado depois de a pessoa sair
// recriava um painel órfão, congelado no último quadro. Agora: presença manda
// no "está compartilhando", a track só diz se já há imagem.

globalThis.playback = playback;
globalThis.microfone = microfone;
globalThis.duck = duck;
globalThis.mixMinus = mixMinus;

Object.assign(globalThis, {
  lerPreferenciasDoMicrofone,
  lerVolumes,
  salvarVolumes,
  volumesDe,
  contextoDeAudio,
  conectarAudioRemoto,
  aplicarVolume,
  aplicarVolumesDoPeer,
  aplicarSurdez,
  alternarSurdez,
  definirVolumeGeral,
  removerAudioRemoto,
  temAudioDeTransmissao,
  toggleMicrophone,
  aplicarGanhoDoMicrofone,
  atualizarPortaoDoMicrofone,
  encerrarMicrofone,
  definirSensibilidade,
  acompanharNivelDoMicrofone,
  aplicarPreferenciasDoMicrofone,
  definirGanhoDoMicrofone,
  switchMicrophone,
  startDucking,
  updateDucking,
  stopDucking,
  mostrarDiagnosticoDeAudio,
  posicionarPainel,
  fecharPaineis,
  abrirPainelDeAudio,
  abrirPainelDeVolume,
  atualizarRotulosDeVolume,
  ajustarVolumeDoPeer,
  unlockRemoteAudio,
});
