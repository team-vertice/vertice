// Bridge with the main Electron process (desktop/preload.cjs). Node
// browser it does not exist, and it is this absence that decides between the selector
// screen and native Chrome.
import type { CaptureSource, AudioOutput } from "@/types/domain";

interface RespostaDeFontes {
  sources?: CaptureSource[];
  error?: string;
}

interface RespostaDeSaidas {
  mode?: "loopback" | "loopback-cancel" | "process-loopback" | "virtual-source" | "unsupported";
  available?: boolean;
  excludesSelf?: boolean;
  outputs?: AudioOutput[];
  diagnostico?: DiagnosticoDeAudio;
  error?: string;
}

export interface DiagnosticoDeAudio {
  modo: "exclusao" | "cancelamento" | "portao" | "desconhecido";
  espelhados?: string[];
  ignorados?: string[];
}

interface RespostaDePreparo {
  mode?: string;
  audioLabel?: string | null;
  excludesSelf?: boolean;
  error?: string;
}

export interface PonteDoDesktop {
  desktop: true;
  platform: NodeJS.Platform;
  listSources(): Promise<RespostaDeFontes>;
  listAudioOutputs(): Promise<RespostaDeSaidas>;
  prepareCapture(opcoes: {
    sourceId: string;
    withSystemAudio: boolean;
    outputId?: string | null;
  }): Promise<RespostaDePreparo>;
  onProcessLoopbackFrame?(ouvinte: (pcm: Uint8Array) => void): () => void;
  releaseCapture(): Promise<unknown>;
  servidor(): Promise<{ emUso: string; configurado: string | null; embutido: boolean; error?: string }>;
  definirServidor(endereco: string | null): Promise<{ ok?: boolean; error?: string }>;
  /**
 * Registers global shortcuts; returns those that the system refused.
 */
  definirAtalhos?(
    mapa: Record<string, string | null>,
  ): Promise<{ recusados?: Record<string, string>; error?: string }>;
  /**
 * Warns when a global shortcut is pressed; returns how to stop.
 */
  aoAtalho?(ouvinte: (acao: string) => void): () => void;
  /**
 * Frameless window controls (Linux and Windows); missing on macOS.
 */
  janela?: ControlesDaJanela;
  /**
 * Shows the Vértice Steam-style notification; clicking opens the room.
 */
  notificar?(aviso: { titulo: string; corpo: string; sala: string; codigoDaSala: string }): void;
  /**
 * Notifies you when they click on a notification; returns how to stop.
 */
  aoClicarNaNotificacao?(ouvinte: (codigoDaSala: string) => void): () => void;
}

export interface ControlesDaJanela {
  minimizar(): void;
  alternarMaximizar(): void;
  /**
 * Closes to the tray; The person who closes the app is "Exit" from there.
 */
  fechar(): void;
  maximizada(): Promise<boolean>;
  /**
 * Notifies you when the window maximizes or restores; returns how to stop.
 */
  aoMudarMaximizada(ouvinte: (maximizada: boolean) => void): () => void;
}

declare global {
  interface Window {
    vertice?: PonteDoDesktop;
  }
}

export function getDesktopBridge(): PonteDoDesktop | null {
  return window.vertice?.desktop ? window.vertice : null;
}

export const noWindows = (): boolean => getDesktopBridge()?.platform === "win32";
