// Ponte com o processo principal do Electron (desktop/preload.cjs). No
// navegador ela não existe, e é essa ausência que decide entre o seletor
// próprio de tela e o nativo do Chrome.
import type { FonteDeCaptura, SaidaDeAudio } from "@/types/domain";

interface RespostaDeFontes {
  sources?: FonteDeCaptura[];
  error?: string;
}

interface RespostaDeSaidas {
  mode?: "loopback" | "loopback-cancel" | "process-loopback" | "virtual-source" | "unsupported";
  available?: boolean;
  excludesSelf?: boolean;
  outputs?: SaidaDeAudio[];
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
  /** Registra os atalhos globais; devolve os que o sistema recusou. */
  definirAtalhos?(
    mapa: Record<string, string | null>,
  ): Promise<{ recusados?: Record<string, string>; error?: string }>;
  /** Avisa quando um atalho global é apertado; devolve como parar. */
  aoAtalho?(ouvinte: (acao: string) => void): () => void;
  /** Controles da janela sem moldura (Linux e Windows); ausente no macOS. */
  janela?: ControlesDaJanela;
  /** Mostra a notificação estilo Steam do Vértice; clicar abre a sala. */
  notificar?(aviso: { titulo: string; corpo: string; sala: string; codigoDaSala: string }): void;
  /** Avisa quando clicam numa notificação; devolve como parar. */
  aoClicarNaNotificacao?(ouvinte: (codigoDaSala: string) => void): () => void;
}

export interface ControlesDaJanela {
  minimizar(): void;
  alternarMaximizar(): void;
  /** Fecha para a bandeja; quem encerra o app é o "Sair" de lá. */
  fechar(): void;
  maximizada(): Promise<boolean>;
  /** Avisa quando a janela maximiza ou restaura; devolve como parar. */
  aoMudarMaximizada(ouvinte: (maximizada: boolean) => void): () => void;
}

declare global {
  interface Window {
    vertice?: PonteDoDesktop;
  }
}

export function obterPonte(): PonteDoDesktop | null {
  return window.vertice?.desktop ? window.vertice : null;
}

export const noWindows = (): boolean => obterPonte()?.platform === "win32";
