// Audio adjustments. All local except microphone gain — which changes what
// the others hear it and so it is in a separate section of the interface.
import { create } from "zustand";
import { ARMAZENAMENTO, PADROES } from "@/config";
import type {
  PreferenciasDoMicrofone,
  VolumesDoParticipante,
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

function guardar(key: string, value: unknown): void {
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
  const guardado = lerNumero(ARMAZENAMENTO.sensibilidade, 0);
  return Math.min(1, Math.max(0, guardado > 1 ? guardado / 100 : guardado));
}

interface EstadoDoAudio {
  mudo: boolean;
  surdo: boolean;
  microfoneAntesDaSurdez: boolean;
  volumeGeral: number;
  ganhoDoMicrofone: number;
  sensibilidade: number;
  preferenciasDoMicrofone: PreferenciasDoMicrofone;
  /**
 * Volumes saved by NOME: the id changes with each connection.
 */
  volumes: Record<string, VolumesDoParticipante>;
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
  definirVolumeGeral: (valor: number) => void;
  definirGanhoDoMicrofone: (valor: number) => void;
  definirSensibilidade: (valor: number) => void;
  definirPreferencias: (mudanca: Partial<PreferenciasDoMicrofone>) => void;
  volumesDe: (nome: string) => VolumesDoParticipante;
  ajustarVolume: (nome: string, mudanca: Partial<VolumesDoParticipante>) => void;
  definirAvisosSonoros: (ativo: boolean) => void;
  definirReceberShake: (ativo: boolean) => void;
  definirNotificacoes: (ativo: boolean) => void;
  definirSomDasNotificacoes: (ativo: boolean) => void;
  definirVolumeDosEfeitos: (valor: number) => void;
  definirProtecaoExtra: (ativo: boolean) => void;
  definirMicrofoneId: (id: string) => void;
  definirSaidaId: (id: string) => void;
}

export const useAudio = create<EstadoDoAudio>((set, get) => ({
  // The microphone is turned on: joining a call does not change what the person
  // he chose. If you want silence, turn it off — and the choice is valid until the app closes.
  mudo: false,
  surdo: false,
  microfoneAntesDaSurdez: true,
  volumeGeral: lerNumero(ARMAZENAMENTO.volumeGeral, 1),
  ganhoDoMicrofone: lerNumero(ARMAZENAMENTO.ganhoDoMicrofone, 1),
  sensibilidade: lerSensibilidade(),
  preferenciasDoMicrofone: lerJson(ARMAZENAMENTO.microfone, {
    ...PADROES.microfone,
  }),
  volumes: lerJson<Record<string, VolumesDoParticipante>>(
    ARMAZENAMENTO.volumes,
    {},
  ),
  avisosSonoros: localStorage.getItem(ARMAZENAMENTO.avisosSonoros) !== "0",
  volumeDosEfeitos: lerNumero(ARMAZENAMENTO.volumeDosEfeitos, 1),
  receberShake: localStorage.getItem(ARMAZENAMENTO.receberShake) !== "0",
  notificacoes: localStorage.getItem(ARMAZENAMENTO.notificacoes) !== "0",
  somDasNotificacoes: localStorage.getItem(ARMAZENAMENTO.somDasNotificacoes) !== "0",
  protecaoExtra: localStorage.getItem(ARMAZENAMENTO.protecaoDeRetorno) === "1",
  microfoneId: lerTexto(ARMAZENAMENTO.microfoneId),
  saidaId: lerTexto(ARMAZENAMENTO.saidaId),

  definirMudo: (muted) => set({ mudo: muted }),
  definirSurdo: (deafened, microfoneAntes) =>
    set((state) => ({
      surdo: deafened,
      microfoneAntesDaSurdez: microfoneAntes ?? state.microfoneAntesDaSurdez,
    })),
  definirVolumeGeral: (volumeGeral) => {
    guardar(ARMAZENAMENTO.volumeGeral, String(volumeGeral));
    set({ volumeGeral });
  },
  definirGanhoDoMicrofone: (ganhoDoMicrofone) => {
    guardar(ARMAZENAMENTO.ganhoDoMicrofone, String(ganhoDoMicrofone));
    set({ ganhoDoMicrofone });
  },
  definirSensibilidade: (sensibilidade) => {
    guardar(ARMAZENAMENTO.sensibilidade, String(sensibilidade));
    set({ sensibilidade });
  },
  definirPreferencias: (mudanca) =>
    set((state) => {
      const preferenciasDoMicrofone = {
        ...state.preferenciasDoMicrofone,
        ...mudanca,
      };
      guardar(ARMAZENAMENTO.microfone, preferenciasDoMicrofone);
      return { preferenciasDoMicrofone };
    }),
  volumesDe: (name) =>
    get().volumes[name] ?? { ...PADROES.volumes },
  ajustarVolume: (name, mudanca) =>
    set((state) => {
      const atual = state.volumes[name] ?? { ...PADROES.volumes };
      const volumes = { ...state.volumes, [name]: { ...atual, ...mudanca } };
      guardar(ARMAZENAMENTO.volumes, volumes);
      return { volumes };
    }),
  definirAvisosSonoros: (avisosSonoros) => {
    guardar(ARMAZENAMENTO.avisosSonoros, avisosSonoros ? "1" : "0");
    set({ avisosSonoros });
  },
  definirVolumeDosEfeitos: (value) => {
    const volumeDosEfeitos = Math.min(2, Math.max(0, value));
    guardar(ARMAZENAMENTO.volumeDosEfeitos, String(volumeDosEfeitos));
    set({ volumeDosEfeitos });
  },
  definirReceberShake: (receberShake) => {
    guardar(ARMAZENAMENTO.receberShake, receberShake ? "1" : "0");
    set({ receberShake });
  },
  definirNotificacoes: (notifications) => {
    guardar(ARMAZENAMENTO.notificacoes, notifications ? "1" : "0");
    set({ notificacoes: notifications });
  },
  definirSomDasNotificacoes: (somDasNotificacoes) => {
    guardar(ARMAZENAMENTO.somDasNotificacoes, somDasNotificacoes ? "1" : "0");
    set({ somDasNotificacoes });
  },
  definirProtecaoExtra: (protecaoExtra) => {
    guardar(ARMAZENAMENTO.protecaoDeRetorno, protecaoExtra ? "1" : "0");
    set({ protecaoExtra });
  },
  definirMicrofoneId: (microfoneId) => {
    guardarOuApagar(ARMAZENAMENTO.microfoneId, microfoneId);
    set({ microfoneId });
  },
  definirSaidaId: (saidaId) => {
    guardarOuApagar(ARMAZENAMENTO.saidaId, saidaId);
    set({ saidaId });
  },
}));
