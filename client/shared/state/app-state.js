// Runtime compartilhado. Não contém regras de negócio; apenas contexto da aplicação.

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
// Estado compartilhado da aplicação.

function createState() {
  return {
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
}


export function initializeState() {
  globalThis.state = createState();
  return globalThis.state;
}
