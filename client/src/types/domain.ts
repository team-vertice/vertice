import type { CargoResumido } from "@/types/roles";
// Interface domain types: what the screen shows and what the user adjusts.

export type ChannelType = "voz" | "transmissao";

/**
 * CSS of a button: object or the string that the bot sends.
 */
export type ButtonStyles = Record<string, string> | string;

/**
 * What a click triggers and how the button is designed.
 */
export interface ButtonAction {
  /**
 * Goes to `interaction.created` when the button is used.
 */
  action: string;
  /**
 * Short label: `title`, `aria-label` and the text next to the icon.
 */
  actionText?: string;
  /**
 * SVG inline; sanitized before drawing.
 */
  Icone?: string;
  styles?: ButtonStyles;
}

/**
 * Icon button: appears on the bottom line of the card and triggers the action on click.
 */
export interface IconButton extends ButtonAction {
  Icone: string;
}

/**
 * Text item: the card shows `texto` and the popup repeats it, changing each
 * `[chave]` by the button of that key (`actions[chave]`).
 */
export interface TextButton {
  texto: string;
  actions: Record<string, ButtonAction>;
  /**
 * Icon that **replaces** the text on the card (the text continues to be that of the
 * popup). It can come alone, with `label`, or both independently.
 */
  Icone?: string;
  /**
 * Short label shown on the card in place of text (with or without icon).
 */
  label?: string;
}

/**
 * Button that a bot places on the card itself (below the name).
 */
export type BotButton = IconButton | TextButton;

/**
 * Discriminant of the text item (the icon has `action` at the top).
 */
export const ehBotaoDeTexto = (botao: BotButton): botao is TextButton =>
  "actions" in botao && Boolean(botao.texto);

export interface Participant {
  id: string;
  nome: string;
  conta: boolean;
  mudo: boolean;
  compartilhando: boolean;
  surdo: boolean;
  /** Camera on: the card on the stage shows the video, with only the name over it. */
  camera?: boolean;
  avatar?: string | null;
  avatarMime?: string | null;
  /**
 * Connection status P2P; "failed" is what explains "I don't listen to so-and-so".
 */
  conexao?: RTCPeerConnectionState;
  /**
 * It's a bot (server/bots/): the stage shows the badge BOT.
 */
  bot?: boolean;
  /**
 * Buttons that the bot placed on the card (only exists in bots).
 */
  botoes?: BotButton[];
  contaId?: string | null;
  usuario?: string;
  cargo?: CargoResumido | null;
  cargos?: CargoResumido[];
  /** Server mute/deafen, imposed by a moderator. */
  mudoServidor?: boolean;
  surdoServidor?: boolean;
  /** This participant is connected to the room's VPN. */
  vpn?: boolean;
  /** VPN address, reported by the desktop agent (10.240.0.0/16). */
  vpnIp?: string | null;
}

export interface ParticipantVolumes {
  voz: number;
  transmissao: number;
  silenciado: boolean;
}

export type NoiseSuppressionMode = "rnnoise" | "web" | "off";

export interface MicrophonePreferences {
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
}

export interface Quality {
  /**
 * 0 = native screen resolution.
 */
  altura: number;
  fps: number;
  /**
 * bits per second of broadcast sound.
 */
  audio: number;
}

export type ViewMode = "grade" | "destaque" | "transmissao";

export interface CaptureSource {
  id: string;
  name: string;
  kind: "screen" | "window";
  thumbnail: string | null;
  icon: string | null;
}

export interface AudioOutput {
  id: string;
  name: string;
  isDefault: boolean;
}

export type SoundNotice =
  | "joined"
  | "moved"
  | "left"
  | "microphone"
  | "deafened"
  | "screen"
  | "shake"
  | "notification";

/**
 * A global panel effect: icon, text and a short audio saved on the server.
 */
export interface Effect {
  id: string;
  texto: string;
  icone: string;
  autor: string;
  mime: string;
  criadoEm: number;
}
