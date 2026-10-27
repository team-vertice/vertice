// Números que governam o comportamento. Ficam juntos para poder ajustar sem
// caçar constantes espalhadas pelo código.

/**
 * Handshake. Este número precisa bater com o do servidor; sobe quando uma
 * mudança quebra a conversa entre as duas pontas. Cliente e servidor carregam
 * cada um a sua cópia — é justamente por isso que se conferem.
 */
export const PROTOCOLO = 1;

/** Injetada na build a partir do package.json. */
export const VERSAO = __VERSAO__;

export const CONEXAO = {
  /** Espera antes de tentar reconectar a sinalização. */
  esperaParaReconectar: 1200,
  /** Depois disso sem retomar a vaga, a chamada é desmontada. */
  limiteParaDesistir: 30_000,
  /** Sem notícia do servidor por este tempo, a conexão é dada como morta. */
  silencioAceitavel: 90_000,
  intervaloDoVigia: 15_000,
  /** De quanto em quanto tempo o tempo de resposta é medido. */
  intervaloDaLatencia: 4_000,
  /** Peso da medição nova na média; o resto é histórico, para o número não
   *  dançar a cada pacote perdido. */
  pesoDaLatencia: 0.3,
} as const;

export const AUDIO = {
  volumeMaximo: 2,
  ganhoDosAvisos: 0.7,
  /** Acima disto, considera-se que o app está emitindo som. */
  limiarDeEmissao: 0.01,
  /** Tempo que o portão segura fechado após o último som. */
  esperaDoPortao: 400,
  /** Redução medida, em dB, a partir da qual o cancelador dispensa o portão.
   *  Abaixo disso ele não está tirando o próprio som e a proteção precisa agir. */
  reducaoQueDispensaOPortao: 10,
  /** Sensibilidade do microfone: tempo aberto após o último som acima do limiar. */
  esperaDoPortaoDoMicrofone: 450,
  /** Acima disto, considera-se que a pessoa está falando. */
  limiarDeFala: 0.02,
  /** Tempo que a marca de "falando" fica de pé após o último som, para não
   *  piscar entre sílabas. */
  esperaDaFala: 320,
  /** De quanto em quanto tempo os níveis são lidos. */
  intervaloDaFala: 90,
} as const;

export const VIDEO = {
  /** Banda máxima por altura de imagem. */
  bandaPorAltura: { 0: 8e6, 1440: 8e6, 1080: 4.5e6, 720: 2e6 } as Record<number, number>,
  /** 60 fps custa quase o dobro de 30. */
  fatorDeQuadrosAltos: 1.6,
} as const;

export const PADROES = {
  qualidade: { altura: 1080, fps: 30, audio: 128_000 },
  volumes: { voz: 1, transmissao: 1, silenciado: false },
  microfone: {
    noiseSuppression: true,
    echoCancellation: true,
    autoGainControl: true,
  },
} as const;

export const ARMAZENAMENTO = {
  idioma: "vertice-idioma",
  nome: "vertice-name",
  volumes: "vertice-volumes",
  volumeGeral: "vertice-volume-geral",
  ganhoDoMicrofone: "vertice-ganho-microfone",
  sensibilidade: "vertice-sensibilidade",
  microfone: "vertice-microfone",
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
} as const;
