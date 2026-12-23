// Bridge with the main Electron process (desktop/preload.cjs). Node
// browser it does not exist, and it is this absence that decides between the selector
// screen and native Chrome.
import type { CaptureSource, AudioOutput } from "@/types/domain";
import type {
  EditorThemeSnapshot,
  SoundPack,
  Theme,
} from "@/types/theme";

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

/** Device-wide choices shared by every server view (desktop only). */
export interface GlobalPreferences {
  language?: "pt" | "en" | "es";
  notifications?: boolean;
  notificationSound?: boolean;
  /** Global VPN firewall profile, shared by every server view. */
  vpnFirewall?: string;
  /** Release version whose "What's new" was dismissed on this device. */
  whatsNewSeen?: string;
  /** Raw localStorage values for the device-wide audio-panel choices. */
  audio?: Record<string, string | null>;
}

export type UpdateState =
  | "indisponivel"
  | "verificando"
  | "disponivel"
  | "baixando"
  | "pronta"
  | "instalando"
  | "atualizada"
  | "erro";

export interface UpdateStatus {
  estado: UpdateState;
  versaoAtual?: string | null;
  versao?: string | null;
  percentual?: number;
  motivo?: string;
  erro?: string;
}

export interface UpdateBridge {
  status(): Promise<UpdateStatus>;
  verificar(): Promise<UpdateStatus>;
  instalar(): Promise<{ ok?: boolean; error?: string }>;
  aoMudar?(ouvinte: (status: UpdateStatus) => void): () => void;
}

/** Colors the shell uses for its own top bar and rail. */
export interface ShellPalette {
  accent: string;
  canvas: string;
  panel: string;
  panelSoft?: string;
  ink: string;
  inkPanel?: string;
  inkCanvas?: string;
  muted: string;
  danger: string;
  /** Era theme surfaces (gradients, edges, radius) when a profile is active. */
  retro?: Record<string, string>;
}

export interface ShellBridge {
  theme(palette: ShellPalette): void;
  /** Themed PNG data URLs for the native tray and window icon. */
  brand?(icons: { tray: string; window: string }): void;
  badge(count: number): void;
  room(name: string): void;
  voice?(active: boolean): void;
  language?(language: string): void;
  /** Opens external URLs/protocols (for example vscode:// theme links). */
  openExternal?(url: string): Promise<unknown> | void;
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

export interface LocalVpnRoomSnapshot {
  room?: string;
  phase?: string;
  ownIp?: string;
  relay?: boolean;
  peers?: Array<{ tag?: string; ip?: string; name?: string }>;
}

export interface VpnAgentEvent {
  /** Agent event kind; status/error change the phase, peer/ping do not. */
  type?: "status" | "peers" | "peer" | "ping" | "error" | "hello" | "response";
  roomCode?: string;
  phase?: "starting" | "searching" | "connecting" | "connected" | "stopped" | "error";
  connected?: boolean;
  relay?: boolean;
  peers?: { name: string; ip?: string; tag?: string; path?: string }[];
  /** Local mesh address reported by the agent. */
  ownIp?: string;
  /** `ping` events: peer tag and round-trip time. */
  tag?: string;
  ms?: number;
  /** Agent error text already translated by the main process. */
  message?: string;
  error?: string;
}

export interface VpnAppPort {
  port: number;
  tcp: boolean;
  udp: boolean;
}

/** One local process listening on TCP/UDP, for the custom firewall editor. */
export interface VpnApp {
  pid: number;
  process: string;
  /** Compact label, e.g. "TCP 25565 · UDP 19132-19133". */
  label: string;
  ports: VpnAppPort[];
}

export interface VpnBridge {
  /** Cheap check: does this build carry the agent binary? */
  disponivel?(): Promise<boolean>;
  status(): Promise<{
    installed: boolean;
    version?: string;
    protocol?: number;
    /** Stable Nuuvia identity tag used to name the local VPN room. */
    fingerprint?: string | null;
    /**
     * Last snapshot per active agent room. A renderer reload keeps the agent
     * process alive, so this lets the boot reconnect reuse the live tunnel
     * instead of aborting and rebuilding it.
     */
    rooms?: LocalVpnRoomSnapshot[];
    error?: string;
  }>;
  install(): Promise<{ ok?: boolean; error?: string }>;
  connect(input: {
    roomCode: string;
    networkId: string;
    capacity: number;
    secret?: string;
    password?: string;
    /** Relay endpoint sent by the server; starts the agent with --server. */
    server?: string;
    /**
     * Host creates the relay room; a local-VPN joiner sends `false` so a wrong
     * address/password fails instead of creating a ghost room. Default true.
     */
    create?: boolean;
    /** Relay UDP endpoint (host:port); starts the agent with --server-udp. */
    serverUdp?: string;
    /** Mesh /16 base; starts the agent with --subnet. */
    subnet?: string;
    /** Global firewall profile, e.g. "all", "games", "custom:tcp:25565,icmp". */
    firewall?: string;
  }): Promise<{ ok?: boolean; error?: string }>;
  setFirewall?(profile: string): Promise<{ ok?: boolean; error?: string }>;
  listApps?(): Promise<{ ok?: boolean; apps?: VpnApp[]; error?: string }>;
  disconnect(roomCode: string): Promise<unknown>;
  onStatus?(listener: (event: VpnAgentEvent) => void): () => void;
}

export interface LocalThemeAsset {
  bytes: Uint8Array;
  mime: string;
  name: string;
}

export interface DeviceThemeLibrary {
  version: 1;
  themes: Theme[];
  packs: SoundPack[];
}

export interface DeviceThemeAsset {
  id: string;
  url: string;
  mime: string;
  name: string;
  size: number;
}

export interface DeviceThemeAssetBytes {
  id: string;
  bytes: Uint8Array;
  mime: string;
  name: string;
  size: number;
}

export interface DeviceThemeLibraryBridge {
  load(): Promise<DeviceThemeLibrary>;
  save(library: DeviceThemeLibrary): Promise<DeviceThemeLibrary>;
  saveAsset(input: {
    bytes: Uint8Array;
    mime: string;
    name: string;
    kind: "background" | "sound";
  }): Promise<DeviceThemeAsset>;
  readAsset(id: string): Promise<DeviceThemeAssetBytes | null>;
  deleteAsset(id: string): Promise<boolean>;
  loadPreferences(scope: string): Promise<unknown | null>;
  savePreferences(scope: string, value: unknown): Promise<void>;
  onChanged?(listener: (change?: unknown) => void): () => void;
  migrationState(): Promise<number>;
  markMigrated(version?: number): Promise<number>;
}

export interface EditorBridgeSessionInfo {
  id: string;
  token: string;
  initiator: "app" | "extension";
  themeId?: string | null;
  name?: string | null;
  request?: Record<string, unknown> | null;
  createdAt?: number;
  appActive?: boolean;
}

export interface EditorBridge {
  info(): Promise<{ url?: string; error?: string }>;
  pending(waitMs?: number): Promise<EditorBridgeSessionInfo[]>;
  createSession(input: {
    initiator?: "app" | "extension";
    themeId?: string;
    name?: string;
    snapshot?: EditorThemeSnapshot;
    request?: Record<string, unknown>;
  }): Promise<EditorBridgeSessionInfo>;
  snapshot(session: { id: string; token: string }): Promise<{
    session?: EditorBridgeSessionInfo;
    snapshot?: EditorThemeSnapshot;
    appActive?: boolean;
  }>;
  attach(session: { id: string; token: string }): Promise<{
    attached?: boolean;
    session?: EditorBridgeSessionInfo;
    snapshot?: EditorThemeSnapshot;
  }>;
  postEvent(
    session: { id: string; token: string },
    payload: Record<string, unknown>,
  ): Promise<{ ok?: boolean; seq?: number }>;
  events(
    session: { id: string; token: string },
    options?: { since?: number; waitMs?: number },
  ): Promise<{
    events?: Record<string, unknown>[];
    cursor?: number;
    closed?: boolean;
  }>;
  close(session: { id: string; token: string }): Promise<{ ok?: boolean }>;
  previews?(): Promise<Array<{ themeId: string; css: string }>>;
  sharePreview?(
    themeId: string,
    css: string | null,
  ): Promise<{ ok?: boolean }>;
  onPreview?(
    listener: (update: { themeId: string; css: string | null }) => void,
  ): () => void;
}

export interface LocalThemeBridge {
  publish(input: {
    publishedId?: string;
    name: string;
    theme: Omit<Theme, "id" | "name" | "origin">;
    background?: LocalThemeAsset | null;
    sounds?: Record<string, LocalThemeAsset | undefined>;
    advancedAssets?: Record<string, LocalThemeAsset | undefined>;
    forced?: boolean;
    startsAt?: number;
    endsAt?: number;
  }): Promise<{ ok?: boolean; id?: string; error?: string }>;
  unpublish(id: string): Promise<{ ok?: boolean; error?: string }>;
  /** Local VS Code editing bridge hosted by the Electron main process. */
  editor?: EditorBridge;
  /** Device-wide library stored in userData (Electron only). */
  local?: DeviceThemeLibraryBridge;
}

export interface PonteDoDesktop {
  desktop: true;
  platform: NodeJS.Platform;
  /** Installed app version reported by Electron; absent in older builds. */
  appVersion?: string;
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
 * Fallback when the configured server is down: starts the embedded server in
 * this process and loads the window from it. The saved address is untouched,
 * so the next launch tries the configured server again.
 */
  iniciarServidorLocal?(): Promise<{ ok?: boolean; url?: string; error?: string }>;
  /**
 * Auto-update status and actions; absent in the browser and in older builds.
 */
  atualizacao?: UpdateBridge;
  /**
 * Prevents the system from suspending the app while a call is active.
 * Desktop only; absent in the browser.
 */
  definirSegundoPlano?(ativo: boolean): Promise<{ ativo?: boolean; error?: string }>;
  /**
 * Registers global shortcuts; returns those that the system refused.
 */
  definirAtalhos?(
    mapa: Record<string, string | null>,
    opcoes?: { persistir?: boolean },
  ): Promise<{ recusados?: Record<string, string>; error?: string }>;
  /**
   * Device-wide shortcut map shared by every server view. Absent in older
   * desktop builds, which fall back to the per-origin localStorage.
   */
  lerAtalhos?(): Promise<{
    atalhos?: Record<string, string | null> | null;
    error?: string;
  }>;
  /**
   * Warns when another server changed the global map; returns how to stop.
   */
  aoAtalhosMudarem?(
    ouvinte: (mapa: Record<string, string | null>) => void,
  ): () => void;
  /**
   * Device-wide language and notification choices, already seeded into this
   * origin's localStorage before the page scripts ran.
   */
  preferenciasGlobais?: GlobalPreferences | null;
  lerPreferencias?(): Promise<{
    preferencias?: GlobalPreferences | null;
    error?: string;
  }>;
  salvarPreferencias?(
    change: GlobalPreferences,
  ): Promise<{ preferencias?: GlobalPreferences; error?: string }>;
  aoPreferenciasMudarem?(
    ouvinte: (preferencias: GlobalPreferences) => void,
  ): () => void;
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
  /** A vertice:// link asked to enter a room on the active server. */
  aoEntrarSala?(ouvinte: (codigoDaSala: string) => void): () => void;
  /** The newspaper button in the shell asked to reopen the release notes. */
  aoAbrirNovidades?(ouvinte: () => void): () => void;
  /**
 * Virtual LAN agent (Nuuvia). Absent in the browser and in builds without the
 * component installed.
 */
  vpn?: VpnBridge;
  /** Local host theme publishing (embedded server). Desktop local mode only. */
  themes?: LocalThemeBridge;
  /** Persistent desktop shell: top bar, rail and server switching. */
  shell?: ShellBridge;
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

// The VPN agent/helper only ship for Windows and Linux; macOS has no
// binaries, so the UI must not offer a tunnel that can never start.
export const getVpnBridge = (): VpnBridge | null => {
  const ponte = getDesktopBridge();
  if (!ponte) return null;
  if (ponte.platform !== "win32" && ponte.platform !== "linux") return null;
  return ponte.vpn ?? null;
};
