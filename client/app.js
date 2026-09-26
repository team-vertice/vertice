// Presente só no app desktop (preload.cjs). No navegador tudo cai no
// seletor nativo do getDisplayMedia.
const bridge = window.vertice?.desktop ? window.vertice : null;
const isWindows = bridge?.platform === "win32";

const share = {
  sources: [],
  outputs: [],
  kind: "screen",
  selectedId: null,
  audioMode: "unsupported",
  audioAvailable: false,
  audioExcludesSelf: false,
  resolve: null,
};

const colors = [
  "avatar-coral",
  "avatar-lime",
  "avatar-yellow",
  "avatar-violet",
];
const state = {
  socket: null,
  authenticated: false,
  account: false,
  name: "",
  rooms: [],
  room: null,
  muted: true,
  screenSharing: false,
  micStream: null,
  screenStream: null,
  systemAudioStream: null,
  // Quando a captura inclui o áudio da própria chamada, o que vai para os
  // outros é a versão atenuada; a original fica aqui para ser encerrada.
  systemAudioSource: null,
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302"] },
    { urls: ["stun:stun.cloudflare.com:3478"] },
  ],
  peers: new Map(),
  selfId: null,
  credentials: null,
  rejoinCode: null,
  seenParticipants: new Set(),
  authMode: "guest",
  // Volumes são locais: mexer aqui não muda nada para os outros.
  volumes: lerVolumes(),
  masterVolume: Number(localStorage.getItem("vertice-volume-geral") ?? 1),
  // Este é o único ganho que os outros ouvem: é o meu microfone saindo.
  micGain: Number(localStorage.getItem("vertice-ganho-microfone") ?? 1),
  micSource: null,
  micPrefs: lerPreferenciasDoMicrofone(),
  // 0 = microfone sempre aberto; acima disso só passa som mais forte que o limiar.
  micThreshold: Number(localStorage.getItem("vertice-sensibilidade") ?? 0),
  // Trava manual: corta o som compartilhado sempre que o app emitir som,
  // mesmo quando a captura já deveria excluir o próprio áudio.
  protecaoExtra: localStorage.getItem("vertice-protecao-retorno") === "1",
  mixMinusAtivo: false,
  // "Surdo" no sentido do Discord: não ouço ninguém e também não falo.
  deafened: false,
  micAntesDaSurdez: true,
  view: "grade",
  viewEscolhidaPeloUsuario: false,
  volumePanelFor: null,
  qualidade: lerQualidade(),
  // Guardas de reentrância: dois cliques rápidos abriam dois dispositivos e
  // o primeiro ficava capturando para sempre.
  busy: { mic: false, screen: false },
};

const elements = {
  roomList: document.querySelector("#roomList"),
  roomTitle: document.querySelector("#roomTitle"),
  roomDescription: document.querySelector("#roomDescription"),
  roomCode: document.querySelector("#roomCode"),
  welcomeTitle: document.querySelector("#welcomeTitle"),
  participantCount: document.querySelector("#participantCount"),
  participantWord: document.querySelector("#participantWord"),
  profileInitials: document.querySelector("#profileInitials"),
  participantGrid: document.querySelector("#participantGrid"),
  remoteMediaGrid: document.querySelector("#remoteMediaGrid"),
  muteButton: document.querySelector("#muteButton"),
  muteIcon: document.querySelector("#muteIcon"),
  deafenButton: document.querySelector("#deafenButton"),
  screenButton: document.querySelector("#screenButton"),
  leaveButton: document.querySelector("#leaveButton"),
  connectionStatus: document.querySelector("#connectionStatus"),
  connectionDetail: document.querySelector("#connectionDetail"),
  toast: document.querySelector("#toast"),
  modalBackdrop: document.querySelector("#modalBackdrop"),
  nameForm: document.querySelector("#nameForm"),
  nameInput: document.querySelector("#nameInput"),
  usernameInput: document.querySelector("#usernameInput"),
  passwordInput: document.querySelector("#passwordInput"),
  guestFields: document.querySelector("#guestFields"),
  accountFields: document.querySelector("#accountFields"),
  guestButton: document.querySelector("#guestButton"),
  profileName: document.querySelector("#profileName"),
  createRoomButton: document.querySelector("#createRoomButton"),
  roomCodeButton: document.querySelector("#roomCodeButton"),
  inviteButton: document.querySelector("#inviteButton"),
  settingsButton: document.querySelector("#settingsButton"),
  registerButton: document.querySelector("#registerButton"),
  loginButton: document.querySelector("#loginButton"),
  joinRoomForm: document.querySelector("#joinRoomForm"),
  joinCodeInput: document.querySelector("#joinCodeInput"),
  closeModal: document.querySelector("#closeModal"),
  serverSettings: document.querySelector("#serverSettings"),
  serverInput: document.querySelector("#serverInput"),
  serverSave: document.querySelector("#serverSave"),
  serverLocal: document.querySelector("#serverLocal"),
  serverHint: document.querySelector("#serverHint"),
  audioSettingsButton: document.querySelector("#audioSettingsButton"),
  audioPanel: document.querySelector("#audioPanel"),
  micGain: document.querySelector("#micGain"),
  micGainValue: document.querySelector("#micGainValue"),
  micSensitivity: document.querySelector("#micSensitivity"),
  micSensitivityValue: document.querySelector("#micSensitivityValue"),
  micLevel: document.querySelector("#micLevel"),
  noiseSuppression: document.querySelector("#noiseSuppression"),
  echoCancellation: document.querySelector("#echoCancellation"),
  feedbackGuard: document.querySelector("#feedbackGuard"),
  audioDiagnostico: document.querySelector("#audioDiagnostico"),
  autoGainControl: document.querySelector("#autoGainControl"),
  masterVolume: document.querySelector("#masterVolume"),
  masterVolumeValue: document.querySelector("#masterVolumeValue"),
  volumePanel: document.querySelector("#volumePanel"),
  volumePanelName: document.querySelector("#volumePanelName"),
  volumeVoice: document.querySelector("#volumeVoice"),
  volumeVoiceValue: document.querySelector("#volumeVoiceValue"),
  volumeStream: document.querySelector("#volumeStream"),
  volumeStreamValue: document.querySelector("#volumeStreamValue"),
  volumeStreamField: document.querySelector("#volumeStreamField"),
  volumeMute: document.querySelector("#volumeMute"),
  shareHint: document.querySelector("#shareHint"),
  shareBackdrop: document.querySelector("#shareBackdrop"),
  shareSources: document.querySelector("#shareSources"),
  shareAudioToggle: document.querySelector("#shareAudioToggle"),
  shareAudioNote: document.querySelector("#shareAudioNote"),
  shareAudioOutput: document.querySelector("#shareAudioOutput"),
  shareOutputField: document.querySelector("#shareOutputField"),
  shareResolution: document.querySelector("#shareResolution"),
  shareAudioBitrate: document.querySelector("#shareAudioBitrate"),
  shareFrameRate: document.querySelector("#shareFrameRate"),
  shareConfirm: document.querySelector("#shareConfirm"),
  shareCancel: document.querySelector("#shareCancel"),
  shareClose: document.querySelector("#shareClose"),
};

// ---- volumes locais ----
//
// Cada participante chega com duas tracks de áudio: a voz (m-line 0) e o som
// da transmissão dele (m-line 1). Cada uma tem o próprio ganho, e tudo passa
// por um ganho geral antes da saída. Nada disso viaja pela rede: é só o que
// esta máquina ouve.
// Qualidade da transmissão: a altura limita a resolução e o fps a fluidez.
// A banda máxima acompanha a escolha, senão o navegador insiste em mandar
// mais do que a rede aguenta e a imagem trava.
const bandasPorAltura = { 0: 8e6, 1440: 8e6, 1080: 4.5e6, 720: 2e6 };

function lerQualidade() {
  const padrao = { altura: 1080, fps: 30, audio: 128000 };
  try {
    return {
      ...padrao,
      ...JSON.parse(localStorage.getItem("vertice-qualidade") || "{}"),
    };
  } catch {
    return padrao;
  }
}

function bandaMaxima() {
  const base = bandasPorAltura[state.qualidade.altura] ?? 4.5e6;
  // 60 fps custa quase o dobro de 30.
  return Math.round(base * (state.qualidade.fps >= 60 ? 1.6 : 1));
}

function restricoesDeVideo() {
  const restricoes = { frameRate: { max: state.qualidade.fps } };
  if (state.qualidade.altura) {
    restricoes.height = { max: state.qualidade.altura };
    restricoes.width = { max: Math.round((state.qualidade.altura * 16) / 9) };
  }
  return restricoes;
}

// O Opus nasce configurado para voz: mono e por volta de 32 kbps. Para música
// e vídeo isso soa abafado, então anunciamos estéreo e uma taxa maior na m-line
// do som da transmissão. Cada lado anuncia o que quer RECEBER; como os dois
// rodam este app, a melhora vale nos dois sentidos.
function ajustarSdpDoAudio(sdp) {
  const taxa = state.qualidade.audio;
  const partes = sdp.split("\r\nm=");
  let audios = 0;
  for (let i = 1; i < partes.length; i += 1) {
    if (!partes[i].startsWith("audio")) continue;
    audios += 1;
    if (audios !== 2) continue; // 1 é a voz; 2 é o som da transmissão
    const carga = partes[i].match(/a=rtpmap:(\d+) opus\/48000\/2/)?.[1];
    if (!carga) continue;
    const parametros = `stereo=1;sprop-stereo=1;useinbandfec=1;maxaveragebitrate=${taxa}`;
    const fmtp = new RegExp(`a=fmtp:${carga} ([^\\r\\n]*)`);
    partes[i] = fmtp.test(partes[i])
      ? partes[i].replace(fmtp, `a=fmtp:${carga} $1;${parametros}`)
      : partes[i].replace(
          new RegExp(`(a=rtpmap:${carga} opus/48000/2\\r\\n)`),
          `$1a=fmtp:${carga} ${parametros}\r\n`,
        );
  }
  return partes.join("\r\nm=");
}

// O limite de banda vive no sender, então vale por conexão e precisa ser
// reaplicado a cada participante novo.
async function aplicarQualidadeDeEnvio(connection) {
  const conexoes = connection
    ? [connection]
    : [...state.peers.values()].map((peer) => peer.connection);
  for (const conexao of conexoes) {
    if (!conexao) continue;
    const senderDeVideo = conexao
      .getSenders()
      .find((item) => item.track?.kind === "video");
    const audios = transceiversOfKind(conexao, "audio");
    const senderDoSom = audios[1]?.sender;
    const ajustes = [
      [senderDeVideo, { maxBitrate: bandaMaxima(), maxFramerate: state.qualidade.fps }],
      [senderDoSom, { maxBitrate: state.qualidade.audio }],
    ];
    for (const [sender, valores] of ajustes) {
      if (!sender) continue;
      try {
        const parametros = sender.getParameters();
        parametros.encodings = parametros.encodings?.length
          ? parametros.encodings
          : [{}];
        Object.assign(parametros.encodings[0], valores);
        await sender.setParameters(parametros);
      } catch (error) {
        console.warn("Não apliquei o limite de qualidade:", error);
      }
    }
  }
}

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

const playback = { context: null, master: null, saidas: new Map() };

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

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(
    () => elements.toast.classList.remove("visible"),
    3500,
  );
}

function send(message) {
  if (state.socket?.readyState === WebSocket.OPEN)
    return state.socket.send(JSON.stringify(message));
  // Antes a mensagem era descartada em silêncio e a interface parecia travada.
  showToast("Sem conexão com o servidor. Tentando reconectar...");
}

function connect() {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  state.socket = new WebSocket(`${protocol}://${location.host}`);
  state.socket.addEventListener("open", () => {
    if (!state.credentials) {
      elements.connectionStatus.textContent = "Servidor conectado";
      elements.connectionDetail.textContent = "escolha uma sala para começar";
      return;
    }
    // Reconexão: o servidor não sabe mais quem somos. Nos reapresentamos e
    // voltamos para a sala, senão o app fica vivo na tela e morto na rede.
    send(state.credentials);
    if (state.rejoinCode) send({ type: "join-room", code: state.rejoinCode });
  });
  state.socket.addEventListener("message", ({ data }) => {
    try {
      handleMessage(JSON.parse(data));
    } catch (error) {
      console.error("Mensagem do servidor ignorada:", error);
    }
  });
  state.socket.addEventListener("close", () => {
    // As conexões P2P antigas morreram junto com a sinalização.
    state.rejoinCode = state.room?.code || state.rejoinCode;
    teardownPeers();
    elements.connectionStatus.textContent = "Servidor desconectado";
    elements.connectionDetail.textContent = "tentando reconectar...";
    setTimeout(connect, 1800);
  });
}

function handleMessage(message) {
  if (message.type === "session") {
    state.selfId = message.id;
    return;
  }
  if (message.type === "ice-config") {
    state.iceServers = message.servers;
    return;
  }
  if (message.type === "rooms") {
    state.rooms = message.rooms;
    renderRooms();
    return;
  }
  if (message.type === "authenticated") {
    state.authenticated = true;
    state.name = message.name;
    state.account = message.account;
    localStorage.setItem("vertice-name", state.name);
    elements.profileName.textContent = state.name;
    elements.modalBackdrop.hidden = true;
    elements.connectionStatus.textContent = "Escolha uma sala";
    elements.connectionDetail.textContent =
      "compartilhe o código com seus amigos";
    showToast(
      message.account
        ? `Conta ${state.name} conectada.`
        : `Olá, ${state.name}.`,
    );
    return;
  }
  if (message.type === "auth-error") {
    state.credentials = null;
    elements.modalBackdrop.hidden = false;
    return showToast(message.message);
  }
  if (message.type === "room-created") {
    // O servidor já coloca quem criou dentro da sala; só esperamos room-joined.
    showToast(`Sala ${message.code} criada.`);
    return;
  }
  if (message.type === "room-joined") {
    // Trocar de sala precisa desmontar a anterior: antes os peers antigos
    // ficavam no grid e as conexões vazavam.
    teardownPeers();
    state.room = message.room;
    state.rejoinCode = message.room.code;
    message.peers.forEach((incoming) => {
      const peer = addPeer(incoming);
      if (peer) createPeer(peer, true);
    });
    renderRoom();
    // O servidor não adivinha nosso estado de microfone/tela: contamos a ele.
    updatePresence();
    updateControls();
    return;
  }
  if (message.type === "peer-joined") {
    addPeer(message.peer);
    renderParticipants();
    return;
  }
  if (message.type === "peer-updated") {
    addPeer(message.peer);
    renderParticipants();
    return;
  }
  if (message.type === "peer-left") {
    removePeer(message.id);
    return;
  }
  if (message.type === "signal") {
    handleSignal(message.from, message.signal);
    return;
  }
  if (message.type === "error") showToast(message.message);
}

function renderRooms() {
  // A lista é reescrita a cada movimento de qualquer pessoa; sem isso o foco
  // do teclado voltava para o body no meio da navegação.
  const focused = document.activeElement?.dataset?.room;
  elements.roomList.innerHTML = state.rooms
    .map(
      (room) =>
        `<button class="room-button ${state.room?.code === room.code ? "active" : ""}" data-room="${escapeHtml(room.code)}"><span class="room-glyph">${escapeHtml(room.icon)}</span><span class="room-name">${escapeHtml(room.name)}</span><span class="room-count">${Number(room.count) || 0}</span></button>`,
    )
    .join("");
  elements.roomList.querySelectorAll("[data-room]").forEach((button) => {
    button.addEventListener("click", () => {
      if (state.room?.code === button.dataset.room) return;
      joinRoom(button.dataset.room);
    });
    if (button.dataset.room === focused) button.focus();
  });
}

function renderRoom() {
  document.body.classList.add("in-room");
  elements.roomTitle.textContent = state.room.name;
  elements.roomDescription.textContent = state.room.description;
  elements.roomCode.textContent = state.room.code;
  elements.welcomeTitle.textContent = `Encontre seu ritmo em ${state.room.name.toLowerCase()}.`;
  renderRooms();
  renderParticipants();
  showToast(`Você entrou em ${state.room.name}. Código: ${state.room.code}`);
}

function renderParticipants() {
  const people = [
    {
      id: "local",
      name: state.name || "visitante",
      initials: getInitials(state.name || "visitante"),
      muted: state.muted,
      screenSharing: state.screenSharing,
      local: true,
    },
    ...state.peers.values(),
  ];
  elements.participantCount.textContent = people.length;
  elements.participantWord.textContent =
    people.length === 1 ? "pessoa na sala" : "pessoas na sala";
  elements.participantGrid.innerHTML = people
    .map(
      (person, index) => {
        const ajustes = person.local ? null : volumesDe(person.name);
        const volume = ajustes
          ? ajustes.silenciado
            ? "silenciado por você"
            : Math.round((ajustes.voz ?? 1) * 100) !== 100
              ? `voz em ${Math.round((ajustes.voz ?? 1) * 100)}%`
              : ""
          : "";
        const estado = person.deafened
          ? "sem ouvir ninguém"
          : person.screenSharing
            ? "compartilhando tela"
            : person.muted
              ? "microfone desligado"
              : "microfone ativo";
        return `<article class="participant ${state.seenParticipants.has(person.id) ? "" : "is-new"} ${person.local && !person.muted ? "is-speaking" : ""} ${ajustes?.silenciado ? "is-silenced" : ""}">
          <div class="avatar ${person.local ? "avatar-coral" : colors[index % colors.length]}">${escapeHtml(person.initials)}</div>
          ${person.local && !person.muted ? '<div class="speaking-wave"><i></i><i></i><i></i></div>' : ""}
          ${person.local ? "" : `<button type="button" class="participant-volume" data-volume-peer="${escapeHtml(person.id)}" title="Volume de ${escapeHtml(person.name)}" aria-label="Volume de ${escapeHtml(person.name)}">${ajustes?.silenciado ? "⊘" : "◍"}</button>`}
          <strong class="participant-name">${escapeHtml(person.name)}${person.local ? " (você)" : ""}</strong>
          <span class="participant-state">${estado}${volume ? ` · ${volume}` : ""}</span>
        </article>`;
      },
    )
    .join("");
  state.seenParticipants = new Set(people.map((person) => person.id));
  elements.profileInitials.textContent = getInitials(state.name || "visitante");
  elements.participantGrid
    .querySelectorAll("[data-volume-peer]")
    .forEach((botao) =>
      botao.addEventListener("click", (evento) => {
        evento.stopPropagation();
        abrirPainelDeVolume(botao.dataset.volumePeer, botao);
      }),
    );
}

function addPeer(incoming) {
  if (!incoming?.id || incoming.id === state.selfId) return null;
  const existing = state.peers.get(incoming.id);
  // Mesclar, nunca substituir: o objeto que vem do servidor não carrega a
  // RTCPeerConnection nem a fila de candidatos, e sobrescrevê-las deixava o
  // áudio em mão única.
  const peer = Object.assign(existing || { pendingCandidates: [] }, incoming);
  peer.initials = getInitials(peer.name || "participante");
  aplicarVolumesDoPeer(peer.id);
  state.peers.set(peer.id, peer);
  sincronizarVideoDoPeer(peer.id);
  renderParticipants();
  return peer;
}
function removePeer(id) {
  const peer = state.peers.get(id);
  peer?.connection?.close();
  state.peers.delete(id);
  removeRemoteAudio(id);
  removeRemoteVideo(id);
  renderParticipants();
}
function removeRemoteAudio(id) {
  removerAudioRemoto(id);
}
function removeRemoteVideo(id) {
  const card = document.querySelector(`[data-media-peer="${id}"]`);
  if (!card) return;
  if (document.fullscreenElement === card) document.exitFullscreen();
  card.querySelector("video").srcObject = null;
  card.remove();
  atualizarPalco();
}
function teardownPeers() {
  state.peers.forEach((peer) => peer.connection?.close());
  state.peers.clear();
  new Set(
    [...document.querySelectorAll("audio[data-peer]")].map(
      (audio) => audio.dataset.peer,
    ),
  ).forEach(removeRemoteAudio);
  elements.remoteMediaGrid.innerHTML = "";
  renderParticipants();
}
function escapeHtml(value) {
  return String(value).replace(
    /[&<>'"]/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[
        character
      ],
  );
}
function getInitials(name) {
  return name
    .split(" ")
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function joinRoom(code) {
  if (!state.authenticated)
    return showToast("Entre com um nome antes de escolher uma sala.");
  send({ type: "join-room", code });
}
function createRoom() {
  if (!state.authenticated)
    return showToast("Entre com um nome antes de criar uma sala.");
  send({ type: "create-room" });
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
    console.warn("Recapturando o microfone para trocar o processamento:", error);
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

  if (state.systemAudioStream && (!captureExcludesSelf || state.protecaoExtra)) {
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

// ---- atenuação contra eco ----
//
// No Windows (e no Linux sem pw-link) a captura do som do PC inclui as vozes
// dos outros participantes, que sairiam de volta para eles como eco. Enquanto
// alguém fala, abaixamos o áudio compartilhado: o caminho da realimentação é
// cortado exatamente nos momentos em que ele existiria. Ataque rápido para
// pegar o início da fala, liberação lenta para a música não ficar tremendo.
const duck = {
  gain: null,
  analisador: null,
  buffer: null,
  timer: null,
  ultimoSom: 0,
};

// Mix-minus: subtrai do áudio capturado o que o próprio app está tocando.
// É melhor que o portão porque a música compartilhada continua enquanto as
// pessoas falam. Se o cancelamento não for bom o bastante, o portão assume.
const mixMinus = { no: null, relatorio: null, desde: 0 };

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

function startDucking(stream) {
  const contexto = contextoDeAudio();
  if (!contexto) return stream;
  try {
    duck.gain = contexto.createGain();
    const destino = contexto.createMediaStreamDestination();
    contexto.createMediaStreamSource(stream).connect(duck.gain).connect(destino);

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
  elements.audioDiagnostico.textContent =
    `Entra na transmissão: ${d.espelhados?.join(", ") || "nada tocando"} · fica de fora (som do app): ${d.ignorados?.join(", ") || "nada"}`;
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
  const jaAberto = state.volumePanelFor === peerId && !elements.volumePanel.hidden;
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
function definirModoDeVisualizacao(modo, escolhaDoUsuario = true) {
  state.view = modo;
  if (escolhaDoUsuario) {
    state.viewEscolhidaPeloUsuario = true;
    try {
      localStorage.setItem("vertice-visualizacao", modo);
    } catch {
      /* sem persistência no modo privado */
    }
  }
  document.body.classList.remove(
    "view-grade",
    "view-destaque",
    "view-transmissao",
  );
  document.body.classList.add(`view-${modo}`);
  document
    .querySelectorAll(".view-button")
    .forEach((botao) =>
      botao.classList.toggle("active", botao.dataset.view === modo),
    );
}

function atualizarPalco() {
  const transmissoes = elements.remoteMediaGrid.children.length;
  document.body.classList.toggle("tem-transmissao", transmissoes > 0);
  // Alguém começou a compartilhar e você ainda não escolheu um modo: o vídeo
  // ganha destaque sozinho, como no Discord.
  if (transmissoes && !state.viewEscolhidaPeloUsuario && state.view === "grade")
    definirModoDeVisualizacao("destaque", false);
  if (!transmissoes && state.view !== "grade")
    definirModoDeVisualizacao("grade", false);
}

async function alternarTelaCheia(card) {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await card.requestFullscreen();
  } catch (error) {
    showToast("Seu sistema não permitiu a tela cheia.");
    console.warn(error);
  }
}

// ---- seletor de fonte (apenas no app desktop) ----
async function openSharePicker() {
  const [sourcesResult, audioResult] = await Promise.all([
    bridge.listSources(),
    bridge.listAudioOutputs(),
  ]);
  if (sourcesResult?.error || !sourcesResult?.sources?.length) {
    showToast("Não consegui listar as telas disponíveis.");
    return null;
  }
  share.sources = sourcesResult.sources;
  share.outputs = audioResult?.outputs || [];
  share.audioMode = audioResult?.mode || "unsupported";
  share.audioAvailable = Boolean(audioResult?.available);
  share.audioExcludesSelf = Boolean(audioResult?.excludesSelf);
  share.kind = share.sources.some((source) => source.kind === "screen")
    ? "screen"
    : "window";
  share.selectedId = null;

  elements.shareAudioToggle.checked = share.audioAvailable;
  elements.shareAudioToggle.disabled = !share.audioAvailable;
  elements.shareAudioNote.textContent = share.audioAvailable
    ? share.audioExcludesSelf
      ? "sem o som da própria chamada, então não dá eco"
      : "o som do app é cortado enquanto ele toca, para não dar eco"
    : share.audioMode === "virtual-source"
      ? "indisponível: PipeWire/PulseAudio não respondeu"
      : "seu sistema não permite capturar o som do PC";

  elements.shareResolution.value = String(state.qualidade.altura);
  elements.shareFrameRate.value = String(state.qualidade.fps);
  elements.shareAudioBitrate.value = String(state.qualidade.audio);
  elements.shareAudioOutput.innerHTML = share.outputs
    .map(
      (output) =>
        `<option value="${escapeHtml(output.id)}"${output.isDefault ? " selected" : ""}>${escapeHtml(output.name)}</option>`,
    )
    .join("");
  syncShareAudioFields();
  renderShareTabs();
  renderShareSources();

  elements.shareBackdrop.hidden = false;
  document.addEventListener("keydown", handleShareKeys);
  elements.shareSources.focus();

  return new Promise((resolve) => {
    share.resolve = resolve;
  });
}

function closeSharePicker(result) {
  elements.shareBackdrop.hidden = true;
  document.removeEventListener("keydown", handleShareKeys);
  const resolve = share.resolve;
  share.resolve = null;
  resolve?.(result);
  elements.screenButton.focus();
}

function handleShareKeys(event) {
  if (event.key === "Escape") {
    event.preventDefault();
    closeSharePicker(null);
    return;
  }
  if (event.key === "Enter" && share.selectedId) {
    event.preventDefault();
    confirmSharePicker();
  }
}

function confirmSharePicker() {
  if (!share.selectedId) return;
  state.qualidade = {
    altura: Number(elements.shareResolution.value),
    fps: Number(elements.shareFrameRate.value),
    audio: Number(elements.shareAudioBitrate.value),
  };
  try {
    localStorage.setItem("vertice-qualidade", JSON.stringify(state.qualidade));
  } catch {
    /* sem persistência no modo privado */
  }
  const withSystemAudio =
    elements.shareAudioToggle.checked && share.audioAvailable;
  closeSharePicker({
    sourceId: share.selectedId,
    withSystemAudio,
    outputId: withSystemAudio ? elements.shareAudioOutput.value : null,
  });
}

function syncShareAudioFields() {
  // A escolha de saída só existe no caminho Linux (source virtual).
  elements.shareOutputField.hidden =
    share.audioMode !== "virtual-source" ||
    !share.outputs.length ||
    !elements.shareAudioToggle.checked;
}

function renderShareTabs() {
  document.querySelectorAll(".share-tab").forEach((tab) => {
    const active = tab.dataset.shareKind === share.kind;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
}

function renderShareSources() {
  const visible = share.sources.filter((source) => source.kind === share.kind);
  if (!visible.length) {
    elements.shareSources.innerHTML = `<p class="share-empty">Nenhuma ${share.kind === "screen" ? "tela" : "janela"} disponível.</p>`;
    return;
  }
  elements.shareSources.innerHTML = visible
    .map(
      (source) => `
      <button type="button" class="share-source" role="option" data-source-id="${escapeHtml(source.id)}" aria-selected="${String(source.id === share.selectedId)}">
        ${source.thumbnail ? `<img src="${source.thumbnail}" alt="" />` : '<span class="share-source-empty"></span>'}
        <span class="share-source-name">
          ${source.icon ? `<img src="${source.icon}" alt="" />` : ""}
          <span title="${escapeHtml(source.name)}">${escapeHtml(source.name)}</span>
        </span>
      </button>`,
    )
    .join("");
  elements.shareSources.querySelectorAll(".share-source").forEach((button) =>
    button.addEventListener("click", () => {
      share.selectedId = button.dataset.sourceId;
      renderShareSources();
      elements.shareConfirm.disabled = false;
    }),
  );
  elements.shareConfirm.disabled = !share.selectedId;
}

async function replaceTracks() {
  for (const peer of state.peers.values())
    if (peer.connection) await addLocalTracks(peer.connection);
}
function updatePresence() {
  send({
    type: "presence",
    muted: state.muted,
    screenSharing: state.screenSharing,
    deafened: state.deafened,
  });
}
function updateControls() {
  elements.muteButton.classList.toggle("is-off", state.muted);
  elements.muteButton.title = state.muted ? "Ligar microfone" : "Desligar microfone";
  elements.muteButton.setAttribute("aria-label", elements.muteButton.title);
  elements.muteButton.setAttribute("aria-pressed", String(!state.muted));
  elements.deafenButton.classList.toggle("is-off", state.deafened);
  elements.deafenButton.title = state.deafened
    ? "Voltar a ouvir"
    : "Silenciar tudo";
  elements.deafenButton.setAttribute("aria-label", elements.deafenButton.title);
  elements.deafenButton.setAttribute("aria-pressed", String(state.deafened));
  elements.screenButton.classList.toggle("active", state.screenSharing);
  elements.screenButton.title = state.screenSharing
    ? "Parar compartilhamento"
    : "Compartilhar tela e áudio do sistema";
  elements.screenButton.setAttribute("aria-label", elements.screenButton.title);
  elements.screenButton.setAttribute(
    "aria-pressed",
    String(state.screenSharing),
  );
  elements.connectionStatus.textContent = state.deafened
    ? "Você não está ouvindo ninguém"
    : state.screenSharing
      ? "Tela e áudio compartilhados"
      : state.muted
        ? "Pronto para conversar"
        : "Você está na conversa";
  elements.connectionDetail.textContent = state.deafened
    ? "microfone e fones desligados"
    : state.screenSharing
      ? state.systemAudioStream?.getAudioTracks().length
        ? "tela e som do PC no ar"
        : "tela no ar, sem som do PC"
      : state.muted
        ? "microfone desligado"
        : "microfone ativo";
  renderParticipants();
}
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
function sincronizarVideoDoPeer(peerId) {
  const peer = state.peers.get(peerId);
  if (!peer) return removeRemoteVideo(peerId);
  if (!peer.screenSharing) return removeRemoteVideo(peerId);
  const track = peer.connection
    ?.getReceivers()
    .find((item) => item.track?.kind === "video")?.track;
  if (!track || track.readyState === "ended") return removeRemoteVideo(peerId);
  // Muda com painel já na tela: tela parada, mantém o último quadro.
  if (track.muted && !document.querySelector(`[data-media-peer="${peerId}"]`))
    return;
  showRemoteVideo(peer, peer.remoteStream);
}

function showRemoteVideo(peer, stream) {
  // Um evento atrasado não pode ressuscitar o painel de quem já saiu.
  if (!state.peers.has(peer.id)) return;
  let card = document.querySelector(`[data-media-peer="${peer.id}"]`);
  if (!card) {
    card = document.createElement("article");
    card.className = "remote-media-card";
    card.dataset.mediaPeer = peer.id;
    card.innerHTML = `
      <video autoplay playsinline muted></video>
      <div class="media-bar">
        <span class="media-name"></span>
        <span class="media-actions">
          <button type="button" class="media-button" data-media-volume title="Volume desta transmissão" aria-label="Volume desta transmissão">◍</button>
          <button type="button" class="media-button" data-media-fullscreen title="Tela cheia" aria-label="Tela cheia">⛶</button>
        </span>
      </div>`;
    card
      .querySelector("[data-media-volume]")
      .addEventListener("click", (evento) => {
        evento.stopPropagation();
        abrirPainelDeVolume(peer.id, evento.currentTarget);
      });
    card
      .querySelector("[data-media-fullscreen]")
      .addEventListener("click", () => alternarTelaCheia(card));
    card
      .querySelector("video")
      .addEventListener("dblclick", () => alternarTelaCheia(card));
    elements.remoteMediaGrid.append(card);
  }
  const video = card.querySelector("video");
  if (video.srcObject !== stream) video.srcObject = stream;
  video.play().catch(() => undefined);
  card.querySelector(".media-name").textContent =
    `${peer.name || "participante"} está compartilhando`;
  atualizarPalco();
}

function createPeer(peer, initiator) {
  if (peer.connection) return peer.connection;
  const connection = new RTCPeerConnection({ iceServers: state.iceServers });
  peer.connection = connection;
  peer.initiator = Boolean(initiator);
  connection.onconnectionstatechange = () => {
    // Limitar a banda antes da negociação terminar às vezes é recusado, então
    // reaplicamos quando a conexão fica de pé.
    if (connection.connectionState === "connected" && state.screenSharing)
      aplicarQualidadeDeEnvio(connection);
    if (connection.connectionState !== "failed") return;
    // Troca de rede derrubava a conexão em silêncio e o peer ficava mudo.
    console.warn(`Conexão com ${peer.name || peer.id} falhou; reiniciando ICE.`);
    if (!peer.initiator) return;
    try {
      connection.restartIce();
    } catch {
      /* navegador sem restartIce: a oferta nova resolve */
    }
    createOffer(peer).catch(() => undefined);
  };
  connection.onicecandidate = ({ candidate }) =>
    candidate &&
    send({
      type: "signal",
      to: peer.id,
      signal: { type: "candidate", candidate },
    });
  connection.ontrack = ({ track, transceiver }) => {
    peer.remoteStream ||= new MediaStream();
    if (!peer.remoteStream.getTracks().some((item) => item.id === track.id))
      peer.remoteStream.addTrack(track);
    const stream = peer.remoteStream;
    if (track.kind === "audio") {
      // A ordem das m-lines é fixa (voz, depois som da transmissão), então dá
      // para saber qual é qual e dar um volume separado a cada uma.
      const canais = connection
        .getTransceivers()
        .filter(
          (item) =>
            (item.receiver.track?.kind || item.sender.track?.kind) === "audio",
        );
      const tipo = canais.indexOf(transceiver) === 1 ? "transmissao" : "voz";
      conectarAudioRemoto(peer, track, tipo);
      if (tipo === "transmissao") renderParticipants();
      return;
    }
    if (track.kind === "video") {
      const sincronizar = () => sincronizarVideoDoPeer(peer.id);
      track.addEventListener("unmute", sincronizar);
      track.addEventListener("mute", sincronizar);
      track.addEventListener("ended", () => removeRemoteVideo(peer.id));
      sincronizar();
    }
  };
  if (initiator)
    createOffer(peer).catch(() =>
      showToast("Não foi possível iniciar a conexão de áudio."),
    );
  return connection;
}

// Layout fixo das m-lines: áudio 0 = microfone, áudio 1 = som do sistema,
// vídeo 0 = tela. Assim trocar de fonte nunca exige renegociar.
function ensureTransceivers(connection) {
  if (connection.getTransceivers().length) return;
  connection.addTransceiver("audio", { direction: "sendrecv" });
  connection.addTransceiver("audio", { direction: "sendrecv" });
  connection.addTransceiver("video", { direction: "sendrecv" });
}

function transceiversOfKind(connection, kind) {
  const all = connection
    .getTransceivers()
    .filter(
      (transceiver) =>
        (transceiver.receiver.track?.kind || transceiver.sender.track?.kind) ===
        kind,
    );
  // Os associados (com mid) são os que estão de fato na negociação; ignorar
  // isso fazia as tracks irem parar em transceivers fantasma e o outro lado
  // recebia tudo mudo.
  const associated = all.filter((transceiver) => transceiver.mid !== null);
  return associated.length ? associated : all;
}

async function assignTrack(transceiver, track) {
  if (!transceiver) return;
  // Quem responde recebe transceivers "recvonly"; sem isto o áudio nunca sai.
  if (transceiver.direction !== "sendrecv") transceiver.direction = "sendrecv";
  await transceiver.sender.replaceTrack(track || null);
}

async function addLocalTracks(connection) {
  const audio = transceiversOfKind(connection, "audio");
  const video = transceiversOfKind(connection, "video");
  await assignTrack(audio[0], state.micStream?.getAudioTracks()[0]);
  await assignTrack(audio[1], state.systemAudioStream?.getAudioTracks()[0]);
  await assignTrack(video[0], state.screenStream?.getVideoTracks()[0]);
  if (state.screenSharing) await aplicarQualidadeDeEnvio(connection);
}
async function createOffer(peer) {
  const connection = createPeer(peer, false);
  ensureTransceivers(connection);
  await addLocalTracks(connection);
  const offer = await connection.createOffer();
  offer.sdp = ajustarSdpDoAudio(offer.sdp);
  await connection.setLocalDescription(offer);
  send({
    type: "signal",
    to: peer.id,
    signal: { type: "offer", description: connection.localDescription },
  });
}
async function handleSignal(id, signal) {
  if (!signal || typeof signal.type !== "string") return;
  let peer = state.peers.get(id);
  if (!peer) {
    peer = {
      id,
      name: "participante",
      initials: "?",
      muted: false,
      pendingCandidates: [],
    };
    state.peers.set(id, peer);
  }
  const connection = createPeer(peer, false);
  try {
    if (signal.type === "offer") {
      // Ofertas cruzadas: quem tem o id menor cede e faz rollback, o outro
      // ignora. Sem isso a conexão travava de vez em qualquer colisão.
      if (connection.signalingState !== "stable") {
        const polite = String(state.selfId) < String(id);
        if (!polite) return;
        await connection.setLocalDescription({ type: "rollback" });
      }
      await connection.setRemoteDescription(signal.description);
      await flushCandidates(peer);
      await addLocalTracks(connection);
      const answer = await connection.createAnswer();
      answer.sdp = ajustarSdpDoAudio(answer.sdp);
      await connection.setLocalDescription(answer);
      send({
        type: "signal",
        to: id,
        signal: { type: "answer", description: connection.localDescription },
      });
    } else if (signal.type === "answer") {
      if (connection.signalingState !== "have-local-offer") return;
      await connection.setRemoteDescription(signal.description);
      await flushCandidates(peer);
    } else if (signal.type === "candidate") {
      if (connection.remoteDescription)
        await connection.addIceCandidate(signal.candidate);
      else
        peer.pendingCandidates = [
          ...(peer.pendingCandidates || []),
          signal.candidate,
        ];
    }
  } catch (error) {
    console.error(`Sinal ${signal.type} de ${id} rejeitado:`, error);
  }
}
async function flushCandidates(peer) {
  const pending = peer.pendingCandidates || [];
  peer.pendingCandidates = [];
  for (const candidate of pending)
    await peer.connection
      .addIceCandidate(candidate)
      .catch((error) => console.warn("Candidato ICE descartado:", error));
}

function leaveRoom() {
  send({ type: "leave-room" });
  teardownPeers();
  state.room = null;
  state.rejoinCode = null;
  if (state.screenSharing) stopScreen();
  state.micStream?.getTracks().forEach((track) => track.stop());
  state.micSource?.getTracks().forEach((track) => track.stop());
  state.micStream = null;
  state.micSource = null;
  state.muted = true;
  updatePresence();
  updateControls();
  renderRooms();
  document.body.classList.remove("in-room");
  elements.roomTitle.textContent = "Nenhuma sala";
  elements.roomDescription.textContent = "escolha uma sala na barra lateral";
  elements.welcomeTitle.textContent = "Encontre seu ritmo.";
  elements.roomCode.textContent = "---";
  elements.connectionStatus.textContent = "Você saiu da sala";
  elements.connectionDetail.textContent = "escolha outra sala para continuar";
}

function setAuthMode(mode) {
  state.authMode = mode;
  document
    .querySelectorAll(".auth-tab")
    .forEach((tab) =>
      tab.classList.toggle("active", tab.dataset.auth === mode),
    );
  elements.guestFields.hidden = mode !== "guest";
  elements.accountFields.hidden = mode !== "account";
  elements.guestButton.hidden = mode !== "guest";
}
function authenticate(type) {
  if (type === "guest") {
    const payload = { type: "guest", name: elements.nameInput.value.trim() };
    // Guardado só em memória, para nos reapresentarmos após uma reconexão.
    state.credentials = payload;
    return send(payload);
  }
  const payload = {
    type,
    username: elements.usernameInput.value.trim(),
    password: elements.passwordInput.value,
  };
  state.credentials = { ...payload, type: "login" };
  send(payload);
}

elements.nameForm.addEventListener("submit", (event) => {
  event.preventDefault();
  // Enter na aba "Conta" entrava como visitante com nome vazio.
  authenticate(state.authMode === "account" ? "login" : "guest");
});
document
  .querySelectorAll(".auth-tab")
  .forEach((tab) =>
    tab.addEventListener("click", () => setAuthMode(tab.dataset.auth)),
  );
elements.registerButton.addEventListener("click", () =>
  authenticate("register"),
);
elements.loginButton.addEventListener("click", () => authenticate("login"));
elements.muteButton.addEventListener("click", toggleMicrophone);
elements.screenButton.addEventListener("click", toggleScreen);
elements.leaveButton.addEventListener("click", leaveRoom);
elements.createRoomButton.addEventListener("click", createRoom);
elements.roomCodeButton.addEventListener("click", async () => {
  if (state.room) {
    await navigator.clipboard?.writeText(state.room.code);
    showToast(`Código ${state.room.code} copiado.`);
  }
});
elements.inviteButton.addEventListener("click", async () => {
  if (state.room) {
    await navigator.clipboard?.writeText(
      `${location.origin}/#${state.room.code}`,
    );
    showToast("Convite copiado.");
  }
});
elements.settingsButton.addEventListener("click", () => {
  elements.modalBackdrop.hidden = false;
  setAuthMode("guest");
  elements.nameInput.value = state.name;
  elements.nameInput.focus();
  mostrarConfiguracaoDeServidor();
});

// A troca de servidor só existe no app desktop: no navegador, o servidor é
// aquele que serviu a página.
async function mostrarConfiguracaoDeServidor() {
  if (!bridge?.servidor) return;
  const info = await bridge.servidor();
  if (info?.error) return;
  elements.serverSettings.hidden = false;
  elements.serverInput.value = info.configurado || "";
  elements.serverHint.textContent = info.embutido
    ? `Usando o servidor desta máquina (${info.emUso}).`
    : `Conectado em ${info.emUso}.`;
}

async function salvarServidor(endereco) {
  const resposta = await bridge.definirServidor(endereco);
  // Quando dá certo o app reinicia sozinho; só o erro volta para cá.
  if (resposta?.error) {
    elements.serverHint.textContent = resposta.error;
    elements.serverInput.focus();
  }
}

elements.serverSave?.addEventListener("click", () =>
  salvarServidor(elements.serverInput.value.trim()),
);
elements.serverLocal?.addEventListener("click", () => salvarServidor(null));
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!elements.audioPanel.hidden || !elements.volumePanel.hidden)
    return fecharPaineis();
  if (elements.modalBackdrop.hidden || !state.authenticated) return;
  elements.modalBackdrop.hidden = true;
});
elements.joinRoomForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const code = elements.joinCodeInput.value.trim();
  if (code) joinRoom(code);
});
document
  .querySelectorAll(".share-tab")
  .forEach((tab) =>
    tab.addEventListener("click", () => {
      share.kind = tab.dataset.shareKind;
      share.selectedId = null;
      renderShareTabs();
      renderShareSources();
    }),
  );
elements.shareAudioToggle.addEventListener("change", syncShareAudioFields);
elements.shareConfirm.addEventListener("click", confirmSharePicker);
elements.shareCancel.addEventListener("click", () => closeSharePicker(null));
elements.shareClose.addEventListener("click", () => closeSharePicker(null));
elements.shareBackdrop.addEventListener("pointerdown", (event) => {
  if (event.target === elements.shareBackdrop) closeSharePicker(null);
});
elements.closeModal?.addEventListener("click", () => {
  if (state.authenticated) elements.modalBackdrop.hidden = true;
  else showToast("Escolha um nome para entrar.");
});

elements.deafenButton.addEventListener("click", alternarSurdez);
elements.audioSettingsButton.addEventListener("click", abrirPainelDeAudio);
elements.micGain.addEventListener("input", () =>
  definirGanhoDoMicrofone(Number(elements.micGain.value) / 100),
);
elements.micSensitivity.addEventListener("input", () =>
  definirSensibilidade(Number(elements.micSensitivity.value) / 100),
);
elements.feedbackGuard.addEventListener("change", () => {
  state.protecaoExtra = elements.feedbackGuard.checked;
  try {
    localStorage.setItem(
      "vertice-protecao-retorno",
      state.protecaoExtra ? "1" : "0",
    );
  } catch {
    /* sem persistência no modo privado */
  }
  if (state.screenSharing)
    showToast("Vale no próximo compartilhamento.");
});
elements.masterVolume.addEventListener("input", () =>
  definirVolumeGeral(Number(elements.masterVolume.value) / 100),
);
[
  ["noiseSuppression", elements.noiseSuppression],
  ["echoCancellation", elements.echoCancellation],
  ["autoGainControl", elements.autoGainControl],
].forEach(([chave, campo]) =>
  campo.addEventListener("change", () => {
    state.micPrefs[chave] = campo.checked;
    aplicarPreferenciasDoMicrofone();
  }),
);
[elements.volumeVoice, elements.volumeStream, elements.volumeMute].forEach(
  (campo) => campo.addEventListener("input", ajustarVolumeDoPeer),
);
document
  .querySelectorAll(".view-button")
  .forEach((botao) =>
    botao.addEventListener("click", () =>
      definirModoDeVisualizacao(botao.dataset.view),
    ),
  );
document.addEventListener("pointerdown", (evento) => {
  if (
    elements.audioPanel.hidden &&
    elements.volumePanel.hidden
  )
    return;
  if (evento.target.closest(".floating-panel, [data-volume-peer], [data-media-volume], #audioSettingsButton"))
    return;
  fecharPaineis();
});
window.addEventListener("resize", fecharPaineis);
document.addEventListener("fullscreenchange", () =>
  document.body.classList.toggle("em-tela-cheia", Boolean(document.fullscreenElement)),
);

document.addEventListener("pointerdown", unlockRemoteAudio, { passive: true });
document.addEventListener("keydown", unlockRemoteAudio, { passive: true });

window.addEventListener("beforeunload", () => {
  send({ type: "leave-room" });
  state.socket?.close();
});
definirModoDeVisualizacao(
  localStorage.getItem("vertice-visualizacao") || "grade",
  false,
);
definirGanhoDoMicrofone(state.micGain);
definirVolumeGeral(state.masterVolume);
elements.profileName.textContent =
  localStorage.getItem("vertice-name") || "visitante";
renderParticipants();
connect();
