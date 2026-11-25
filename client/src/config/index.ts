// Numbers that govern behavior. They stay together so you can adjust without
// hunt for constants scattered throughout the code.

/**
 * Handshaking. This number must match that of the server; rises when a
 * change breaks the conversation between both ends. Client and server load
 * each one their own copy — that's precisely why they check each other.
 */
export const PROTOCOLO = 1;

/** Injetada na build a partir do package.json. */
export const VERSAO = __VERSAO__;

export const CONEXAO = {
  /**
 * Wait before trying to reconnect the signal. It doubles on every failed
 * attempt so an off server is not hammered every second.
 */
  esperaParaReconectar: 1200,
  /**
 * Ceiling for the reconnect wait.
 */
  esperaMaximaParaReconectar: 30_000,
  /**
 * After that, without resuming the seat, the call is dismantled.
 */
  limiteParaDesistir: 20_000,
  /**
 * Silence longer than this is suspicious: the server pings every 25 s, so
 * the banner warns before declaring the connection dead.
 */
  silencioParaAviso: 30_000,
  /**
 * With the window visible the latency echo runs every 4 s; 15 s without any
 * answer is already unusual and shows the reconnecting pill.
 */
  silencioVisivelParaAviso: 15_000,
  /**
 * With no news from the server for this time, the connection is considered dead.
 * One missed ping plus a generous margin: a quiet call is not a dropped one.
 */
  silencioAceitavel: 40_000,
  intervaloDoVigia: 5_000,
  /**
 * How often is the response time measured.
 */
  intervaloDaLatencia: 4_000,
  /**
 * New measurement weight on average; the rest is history, for the number no
 *  dance with every lost package.
 */
  pesoDaLatencia: 0.3,
} as const;

export const AUDIO = {
  volumeMaximo: 2,
  ganhoDosAvisos: 0.7,
  /**
 * Above this, the app is considered to be emitting sound.
 */
  limiarDeEmissao: 0.01,
  /**
 * Time the gate holds closed after the last sound.
 */
  esperaDoPortao: 400,
  /**
 * Measured reduction, in dB, at which the canceller dismisses the gate.
 *  Below that it is not removing its own sound and the protection needs to act.
 */
  reducaoQueDispensaOPortao: 10,
  /**
 * Microphone sensitivity: open time after the last sound above threshold.
 */
  esperaDoPortaoDoMicrofone: 450,
  /**
 * Above this, the person is considered to be speaking.
 */
  limiarDeFala: 0.02,
  /**
 * Time that the "speaking" mark remains after the last sound, so as not to
 *  flash between syllables.
 */
  esperaDaFala: 320,
  /**
 * How often the levels are read.
 */
  intervaloDaFala: 90,
} as const;

export const VIDEO = {
  /**
 * Maximum bandwidth per image height.
 */
  bandaPorAltura: { 0: 8e6, 1440: 8e6, 1080: 4.5e6, 720: 2e6 } as Record<number, number>,
  /** 60 fps custa quase o dobro de 30. */
  fatorDeQuadrosAltos: 1.6,
} as const;

/**
 * Temporary A/B experiment. Revert by setting `escalaDeGanho: 1` and
 * `semGanhoAutomatico: false`.
 */
export const EXPERIMENTO_AUDIO = {
  /** 2 = the old 200% becomes the new 100%, and 400% becomes 200%. */
  escalaDeGanho: 2,
  /** Force browser AGC off and hide its checkbox while testing. */
  semGanhoAutomatico: true,
} as const;

export const PADROES = {
  qualidade: { altura: 1080, fps: 30, audio: 128_000 },
  volumes: { voz: 1, transmissao: 1, silenciado: false },
  microfone: {
    noiseSuppression: true,
    echoCancellation: true,
    autoGainControl: !EXPERIMENTO_AUDIO.semGanhoAutomatico,
  },
} as const;

export const STORAGE = {
  language: "vertice-idioma",
  nome: "vertice-name",
  volumes: "vertice-volumes",
  volumeGeral: "vertice-volume-geral",
  ganhoDoMicrofone: "vertice-ganho-microfone",
  sensibilidade: "vertice-sensibilidade",
  microfone: "vertice-microfone",
  microfoneModo: "vertice-microfone-modo",
  qualidade: "vertice-qualidade",
  visualizacao: "vertice-visualizacao",
  protecaoDeRetorno: "vertice-protecao-retorno",
  avisosSonoros: "vertice-avisos-sonoros",
  receberShake: "vertice-receber-shake",
  notificacoes: "vertice-notificacoes",
  somDasNotificacoes: "vertice-som-das-notificacoes",
  volumeDosEfeitos: "vertice-volume-dos-efeitos",
  microfoneId: "vertice-dispositivo-microfone",
  saidaId: "vertice-dispositivo-saida",
  chatPosicao: "vertice-chat-posicao",
  atalhos: "vertice-atalhos",
  participantesRecolhidos: "vertice-participantes-recolhidos",
  gruposRecolhidos: "vertice-grupos-recolhidos",
  ordemDasSalas: "vertice-ordem-das-salas",
  gruposDasSalas: "vertice-grupos-das-salas",
  sessao: "vertice-sessao",
  status: "vertice-status",
  servidor: "vertice-servidor",
  vpnFirewall: "vertice-vpn-firewall",
  localVpn: "vertice-vpn-local",
  themes: "vertice-themes",
  serverThemes: "vertice-server-themes",
} as const;
