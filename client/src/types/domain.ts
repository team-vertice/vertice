// Tipos do domínio da interface: o que a tela mostra e o que o usuário ajusta.

export type TipoDeCanal = "voz" | "transmissao";

/** CSS de um botão: objeto ou a string que o bot manda. */
export type EstilosDeBotao = Record<string, string> | string;

/** O que um clique dispara e como o botão se desenha. */
export interface AcaoDeBotao {
  /** Vai no `interaction.created` quando o botão é usado. */
  action: string;
  /** Rótulo curto: `title`, `aria-label` e o texto ao lado do ícone. */
  actionText?: string;
  /** SVG inline; sanitizado antes de desenhar. */
  Icone?: string;
  styles?: EstilosDeBotao;
}

/** Botão de ícone: aparece na linha da base do card e dispara a ação no clique. */
export interface BotaoDeIcone extends AcaoDeBotao {
  Icone: string;
}

/**
 * Item de texto: o card mostra `texto` e o popup o repete trocando cada
 * `[chave]` pelo botão daquela chave (`actions[chave]`).
 */
export interface BotaoDeTexto {
  texto: string;
  actions: Record<string, AcaoDeBotao>;
  /**
   * Ícone que **substitui** o texto no card (o texto continua sendo o do
   * popup). Pode vir sozinho, com `label`, ou os dois independentes.
   */
  Icone?: string;
  /** Rótulo curto mostrado no card no lugar do texto (com ou sem ícone). */
  label?: string;
}

/** Botão que um bot põe no próprio card (abaixo do nome). */
export type BotaoDeBot = BotaoDeIcone | BotaoDeTexto;

/** Discriminante do item de texto (o de ícone tem `action` no topo). */
export const ehBotaoDeTexto = (botao: BotaoDeBot): botao is BotaoDeTexto =>
  "actions" in botao && Boolean(botao.texto);

export interface Participante {
  id: string;
  nome: string;
  conta: boolean;
  mudo: boolean;
  compartilhando: boolean;
  surdo: boolean;
  /** Estado da conexão P2P; "failed" é o que explica "não ouço fulano". */
  conexao?: RTCPeerConnectionState;
  /** É um bot (server/bots/): o palco mostra o selo BOT. */
  bot?: boolean;
  /** Botões que o bot pôs no card (só existe em bot). */
  botoes?: BotaoDeBot[];
}

export interface VolumesDoParticipante {
  voz: number;
  transmissao: number;
  silenciado: boolean;
}

export interface PreferenciasDoMicrofone {
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
}

export interface Qualidade {
  /** 0 = resolução nativa da tela. */
  altura: number;
  fps: number;
  /** bits por segundo do som da transmissão. */
  audio: number;
}

export type ModoDeVisualizacao = "grade" | "destaque" | "transmissao";

export interface FonteDeCaptura {
  id: string;
  name: string;
  kind: "screen" | "window";
  thumbnail: string | null;
  icon: string | null;
}

export interface SaidaDeAudio {
  id: string;
  name: string;
  isDefault: boolean;
}

export type AvisoSonoro = "entrou" | "saiu" | "microfone" | "surdez" | "tela" | "shake" | "notificacao";

/** Um efeito do painel global: ícone, texto e um áudio curto guardado no servidor. */
export interface Efeito {
  id: string;
  texto: string;
  icone: string;
  autor: string;
  mime: string;
  criadoEm: number;
}
