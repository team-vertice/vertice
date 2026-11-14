// Audio adjustments. All local except microphone gain — which changes what
// the others hear it and so it is in a separate section of the interface.
import { create } from "zustand";
import { STORAGE, PADROES, EXPERIMENTO_AUDIO } from "@/config";
import type {
  MicrophonePreferences,
  NoiseSuppressionMode,
  ParticipantVolumes,
} from "@/types/domain";

function lerJson<T>(key: string, padrao: T): T {
  try {
    const bruto = localStorage.getItem(key);
    return bruto ? ({ ...padrao, ...JSON.parse(bruto) } as T) : padrao;
  } catch {
    return padrao;
  }
}

function lerNumero(key: string, padrao: number): number {
  const bruto = Number(localStorage.getItem(key));
  return Number.isFinite(bruto) && localStorage.getItem(key) !== null
    ? bruto
    : padrao;
}

function lerTexto(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function modoDeSupressao(
  guardado: string | null,
  noiseSuppression: boolean,
): NoiseSuppressionMode {
  if (guardado === "rnnoise" || guardado === "web" || guardado === "off")
    return guardado;
  // Migration: the old checkbox only had on/off, and "on" meant the browser.
  return noiseSuppression ? "web" : "off";
}

const preferenciasIniciais = {
  ...lerJson(STORAGE.microfone, { ...PADROES.microfone }),
  ...(EXPERIMENTO_AUDIO.semGanhoAutomatico
    ? { autoGainControl: false }
    : {}),
};
const modoDeSupressaoInicial = modoDeSupressao(
  lerTexto(STORAGE.microfoneModo) || null,
  preferenciasIniciais.noiseSuppression,
);

/**
 * Empty text is "system default": nothing to save.
 */
function guardarOuApagar(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /*
 * private mode: only valid for this session
 */
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(
      key,
      typeof value === "string" ? value : JSON.stringify(value),
    );
  } catch {
    /*
 * private mode: only valid for this session
 */
  }
}

/**
 * Microphone gate threshold, in range 0 to 1 — not microphone role
 * control. A previous version recorded the control's raw value (0 to 30) here,
 * which as amplitude would keep the microphone always closed; above 1 is
 * impossible, so it's an old reading and goes back to the right scale.
 */
function lerSensibilidade(): number {
  const guardado = lerNumero(STORAGE.sensibilidade, 0);
  return Math.min(1, Math.max(0, guardado > 1 ? guardado / 100 : guardado));
}

interface AudioState {
  mudo: boolean;
  surdo: boolean;
  microfoneAntesDaSurdez: boolean;
  volumeGeral: number;
  ganhoDoMicrofone: number;
  sensibilidade: number;
  preferenciasDoMicrofone: MicrophonePreferences;
  /** RNNoise, the browser suppressor, or nothing. */
  supressaoDeRuido: NoiseSuppressionMode;
  /**
 * Volumes saved by NAME: the id changes with each connection.
 */
  volumes: Record<string, ParticipantVolumes>;
  avisosSonoros: boolean;
  /**
 * Accept the "attention-seeking" (screen shakes and sound plays) coming from others.
 */
  receberShake: boolean;
  /**
 * Notify you of chat messages and mentions (card or system notification).
 */
  notificacoes: boolean;
  /**
 * Play the sound when a notification arrives.
 */
  somDasNotificacoes: boolean;
  /**
 * Local volume of panel effects (what I hear, mine and others).
 */
  volumeDosEfeitos: number;
  protecaoExtra: boolean;
  /**
 * deviceId chosen; empty is the system default.
 */
  microfoneId: string;
  saidaId: string;

  definirMudo: (mudo: boolean) => void;
  definirSurdo: (surdo: boolean, microfoneAntes?: boolean) => void;
  setMasterVolume: (valor: number) => void;
  definirGanhoDoMicrofone: (valor: number) => void;
  setSensitivity: (valor: number) => void;
  definirPreferencias: (mudanca: Partial<MicrophonePreferences>) => void;
  definirSupressaoDeRuido: (mode: NoiseSuppressionMode) => void;
  volumesDe: (nome: string) => ParticipantVolumes;
  ajustarVolume: (nome: string, mudanca: Partial<ParticipantVolumes>) => void;
  definirAvisosSonoros: (ativo: boolean) => void;
  definirReceberShake: (ativo: boolean) => void;
  definirNotificacoes: (ativo: boolean) => void;
  definirSomDasNotificacoes: (ativo: boolean) => void;
  definirVolumeDosEfeitos: (valor: number) => void;
  definirProtecaoExtra: (ativo: boolean) => void;
  definirMicrofoneId: (id: string) => void;
  definirSaidaId: (id: string) => void;
}

export const useAudio = create<AudioState>((set, get) => ({
  // The microphone is turned on: joining a call does not change what the person
  // he chose. If you want silence, turn it off — and the choice is valid until the app closes.
  mudo: false,
  surdo: false,
  microfoneAntesDaSurdez: true,
  volumeGeral: lerNumero(STORAGE.volumeGeral, 1),
  ganhoDoMicrofone: lerNumero(STORAGE.ganhoDoMicrofone, 1),
  sensibilidade: lerSensibilidade(),
  preferenciasDoMicrofone: preferenciasIniciais,
  supressaoDeRuido: modoDeSupressaoInicial,
  volumes: lerJson<Record<string, ParticipantVolumes>>(
    STORAGE.volumes,
    {},
  ),
  avisosSonoros: localStorage.getItem(STORAGE.avisosSonoros) !== "0",
  volumeDosEfeitos: lerNumero(STORAGE.volumeDosEfeitos, 1),
  receberShake: localStorage.getItem(STORAGE.receberShake) !== "0",
  notificacoes: localStorage.getItem(STORAGE.notificacoes) !== "0",
  somDasNotificacoes: localStorage.getItem(STORAGE.somDasNotificacoes) !== "0",
  protecaoExtra: localStorage.getItem(STORAGE.protecaoDeRetorno) === "1",
  microfoneId: lerTexto(STORAGE.microfoneId),
  saidaId: lerTexto(STORAGE.saidaId),

  definirMudo: (muted) => set({ mudo: muted }),
  definirSurdo: (deafened, microfoneAntes) =>
    set((state) => ({
      surdo: deafened,
      microfoneAntesDaSurdez: microfoneAntes ?? state.microfoneAntesDaSurdez,
    })),
  setMasterVolume: (volumeGeral) => {
    save(STORAGE.volumeGeral, String(volumeGeral));
    set({ volumeGeral });
  },
  definirGanhoDoMicrofone: (ganhoDoMicrofone) => {
    save(STORAGE.ganhoDoMicrofone, String(ganhoDoMicrofone));
    set({ ganhoDoMicrofone });
  },
  setSensitivity: (sensibilidade) => {
    save(STORAGE.sensibilidade, String(sensibilidade));
    set({ sensibilidade });
  },
  definirPreferencias: (mudanca) =>
    set((state) => {
      const preferenciasDoMicrofone = {
        ...state.preferenciasDoMicrofone,
        ...mudanca,
        ...(EXPERIMENTO_AUDIO.semGanhoAutomatico
          ? { autoGainControl: false }
          : {}),
      };
      save(STORAGE.microfone, preferenciasDoMicrofone);
      // The checkbox still exists in a few internal calls; keep the public
      // three-state mode in sync with it.
      const supressaoDeRuido =
        typeof mudanca.noiseSuppression === "boolean"
          ? mudanca.noiseSuppression
            ? "web"
            : "off"
          : state.supressaoDeRuido;
      save(STORAGE.microfoneModo, supressaoDeRuido);
      return { preferenciasDoMicrofone, supressaoDeRuido };
    }),
  definirSupressaoDeRuido: (mode) =>
    set((state) => {
      const preferenciasDoMicrofone = {
        ...state.preferenciasDoMicrofone,
        noiseSuppression: mode === "web",
      };
      save(STORAGE.microfone, preferenciasDoMicrofone);
      save(STORAGE.microfoneModo, mode);
      return { supressaoDeRuido: mode, preferenciasDoMicrofone };
    }),
  volumesDe: (name) =>
    get().volumes[name] ?? { ...PADROES.volumes },
  ajustarVolume: (name, mudanca) =>
    set((state) => {
      const atual = state.volumes[name] ?? { ...PADROES.volumes };
      const volumes = { ...state.volumes, [name]: { ...atual, ...mudanca } };
      save(STORAGE.volumes, volumes);
      return { volumes };
    }),
  definirAvisosSonoros: (avisosSonoros) => {
    save(STORAGE.avisosSonoros, avisosSonoros ? "1" : "0");
    set({ avisosSonoros });
  },
  definirVolumeDosEfeitos: (value) => {
    const volumeDosEfeitos = Math.min(2, Math.max(0, value));
    save(STORAGE.volumeDosEfeitos, String(volumeDosEfeitos));
    set({ volumeDosEfeitos });
  },
  definirReceberShake: (receberShake) => {
    save(STORAGE.receberShake, receberShake ? "1" : "0");
    set({ receberShake });
  },
  definirNotificacoes: (notifications) => {
    save(STORAGE.notificacoes, notifications ? "1" : "0");
    set({ notificacoes: notifications });
  },
  definirSomDasNotificacoes: (somDasNotificacoes) => {
    save(STORAGE.somDasNotificacoes, somDasNotificacoes ? "1" : "0");
    set({ somDasNotificacoes });
  },
  definirProtecaoExtra: (protecaoExtra) => {
    save(STORAGE.protecaoDeRetorno, protecaoExtra ? "1" : "0");
    set({ protecaoExtra });
  },
  definirMicrofoneId: (microfoneId) => {
    guardarOuApagar(STORAGE.microfoneId, microfoneId);
    set({ microfoneId });
  },
  definirSaidaId: (saidaId) => {
    guardarOuApagar(STORAGE.saidaId, saidaId);
    set({ saidaId });
  },
}));
