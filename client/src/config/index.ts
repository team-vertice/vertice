// Numbers that govern behavior. They stay together so you can adjust without
// hunting for constants scattered throughout the code.

/**
 * Handshaking. This number must match that of the server; it rises when a
 * change breaks the conversation between both ends. Client and server load
 * their own copy — that's precisely why they check each other.
 */
export const PROTOCOL = 2;

/** Injected at build time from package.json. */
export const VERSION = __VERSAO__;
export const MIN_VERSION = __MIN_VERSION__;

export const CONNECTION = {
  /**
   * Wait before trying to reconnect the signal. It doubles on every failed
   * attempt so an off server is not hammered every second.
   */
  reconnectDelay: 1200,
  /**
   * Ceiling for the reconnect wait.
   */
  maxReconnectDelay: 30_000,
  /**
   * After that, without resuming the seat, the call is dismantled.
   */
  giveUpTimeout: 20_000,
  /**
   * Silence longer than this is suspicious: the server pings every 25 s, so
   * the banner warns before declaring the connection dead.
   */
  warningSilence: 30_000,
  /**
   * With the window visible the latency echo runs every 4 s; 15 s without any
   * answer is already unusual and shows the reconnecting pill.
   */
  visibleWarningSilence: 15_000,
  /**
   * With no news from the server for this time, the connection is considered dead.
   * One missed ping plus a generous margin: a quiet call is not a dropped one.
   */
  acceptableSilence: 40_000,
  watchdogInterval: 5_000,
  /**
   * How often the response time is measured.
   */
  latencyInterval: 4_000,
  /**
   * New measurement weight on average; the rest is history, so the number does
   * not dance with every lost package.
   */
  latencyWeight: 0.3,
} as const;

export const AUDIO = {
  maxVolume: 2,
  noticeGain: 0.7,
  /**
   * Above this, the app is considered to be emitting sound.
   */
  emissionThreshold: 0.01,
  /**
   * Time the gate holds closed after the last sound.
   */
  gateHold: 400,
  /**
   * Measured reduction, in dB, at which the canceller dismisses the gate.
   * Below that it is not removing its own sound and the protection needs to act.
   */
  reductionThatSkipsGate: 10,
  /**
   * Microphone sensitivity: open time after the last sound above threshold.
   */
  microphoneGateHold: 450,
  /**
   * Above this, the person is considered to be speaking.
   */
  speechThreshold: 0.02,
  /**
   * Time that the "speaking" mark remains after the last sound, so as not to
   * flash between syllables.
   */
  speechHold: 320,
  /**
   * How often the levels are read.
   */
  speechInterval: 90,
} as const;

export const VIDEO = {
  /**
   * Maximum bandwidth per image height.
   */
  bandwidthByHeight: { 0: 8e6, 1440: 8e6, 1080: 4.5e6, 720: 2e6 } as Record<number, number>,
  /** 60 fps costs almost twice as much as 30. */
  highFrameRateFactor: 1.6,
} as const;

/**
 * Temporary A/B experiment. Revert by setting `gainScale: 1` and
 * `withoutAutoGain: false`.
 */
export const AUDIO_EXPERIMENT = {
  /** 2 = the old 200% becomes the new 100%, and 400% becomes 200%. */
  gainScale: 2,
  /** Force browser AGC off and hide its checkbox while testing. */
  withoutAutoGain: true,
} as const;

export const DEFAULTS = {
  quality: { altura: 1080, fps: 30, audio: 128_000 },
  volumes: { voz: 1, transmissao: 1, silenciado: false },
  microphone: {
    noiseSuppression: true,
    echoCancellation: true,
    autoGainControl: !AUDIO_EXPERIMENT.withoutAutoGain,
  },
} as const;

// The storage values stay in Portuguese for compatibility with preferences
// already saved in the browser. Only the code identifiers are translated.
export const STORAGE = {
  language: "vertice-idioma",
  name: "vertice-name",
  volumes: "vertice-volumes",
  masterVolume: "vertice-volume-geral",
  microphoneGain: "vertice-ganho-microfone",
  sensitivity: "vertice-sensibilidade",
  microphone: "vertice-microfone",
  microphoneMode: "vertice-microfone-modo",
  quality: "vertice-qualidade",
  view: "vertice-visualizacao",
  returnProtection: "vertice-protecao-retorno",
  soundNotices: "vertice-avisos-sonoros",
  receiveShake: "vertice-receive-shake",
  notifications: "vertice-notificacoes",
  notificationSound: "vertice-som-das-notificacoes",
  effectsVolume: "vertice-volume-dos-efeitos",
  microphoneId: "vertice-dispositivo-microfone",
  outputId: "vertice-dispositivo-saida",
  chatPosition: "vertice-chat-posicao",
  shortcuts: "vertice-atalhos",
  collapsedParticipants: "vertice-participantes-recolhidos",
  collapsedGroups: "vertice-grupos-recolhidos",
  roomOrder: "vertice-ordem-das-salas",
  roomGroups: "vertice-grupos-das-salas",
  session: "vertice-sessao",
  status: "vertice-status",
  server: "vertice-servidor",
  notificationsCenter: "vertice-central-notificacoes",
  vpnFirewall: "vertice-vpn-firewall",
  localVpn: "vertice-vpn-local",
  themes: "vertice-themes",
  serverThemes: "vertice-server-themes",
} as const;
