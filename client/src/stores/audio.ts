// Audio adjustments. All local except microphone gain — which changes what
// the others hear and so it is in a separate section of the interface.
import { create } from "zustand";
import { STORAGE, DEFAULTS, AUDIO_EXPERIMENT } from "@/config";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import type {
  MicrophonePreferences,
  NoiseSuppressionMode,
  ParticipantVolumes,
} from "@/types/domain";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}

function readNumber(key: string, fallback: number): number {
  const raw = Number(localStorage.getItem(key));
  return Number.isFinite(raw) && localStorage.getItem(key) !== null
    ? raw
    : fallback;
}

function readText(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function suppressionMode(
  stored: string | null,
  noiseSuppression: boolean,
): NoiseSuppressionMode {
  if (stored === "rnnoise" || stored === "web" || stored === "off")
    return stored;
  // Migration: the old checkbox only had on/off, and "on" meant the browser.
  return noiseSuppression ? "web" : "off";
}

const initialPreferences = {
  ...readJson(STORAGE.microphone, { ...DEFAULTS.microphone }),
  ...(AUDIO_EXPERIMENT.withoutAutoGain
    ? { autoGainControl: false }
    : {}),
};
const initialSuppressionMode = suppressionMode(
  readText(STORAGE.microphoneMode) || null,
  initialPreferences.noiseSuppression,
);

// Device-wide audio-panel choices; the main process persists them and every
// server view receives the same values.
const GLOBAL_AUDIO_KEYS = new Set<string>([
  STORAGE.microphoneGain,
  STORAGE.sensitivity,
  STORAGE.microphone,
  STORAGE.microphoneMode,
  STORAGE.microphoneId,
  STORAGE.outputId,
  STORAGE.masterVolume,
  STORAGE.effectsVolume,
  STORAGE.soundNotices,
  STORAGE.receiveShake,
  STORAGE.returnProtection,
]);

function mirrorGlobalAudio(key: string, value: string | null): void {
  if (!GLOBAL_AUDIO_KEYS.has(key)) return;
  void getDesktopBridge()?.salvarPreferencias?.({
    audio: { [key]: value },
  });
}

/**
 * Empty text is "system default": nothing to save.
 */
function saveOrDelete(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    mirrorGlobalAudio(key, value || null);
  } catch {
    /*
 * private mode: only valid for this session
 */
  }
}

function save(key: string, value: unknown): void {
  try {
    const serialized =
      typeof value === "string" ? value : JSON.stringify(value);
    localStorage.setItem(key, serialized);
    mirrorGlobalAudio(key, serialized);
  } catch {
    /*
 * private mode: only valid for this session
 */
  }
}

/**
 * Microphone gate threshold, in range 0 to 1 — not a microphone volume
 * control. A previous version recorded the control's raw value (0 to 30) here,
 * which as amplitude would keep the microphone always closed; above 1 is
 * impossible, so it's an old reading and goes back to the right scale.
 */
function readSensitivity(): number {
  const stored = readNumber(STORAGE.sensitivity, 0);
  return Math.min(1, Math.max(0, stored > 1 ? stored / 100 : stored));
}

interface AudioState {
  muted: boolean;
  deafened: boolean;
  microphoneBeforeDeafening: boolean;
  masterVolume: number;
  microphoneGain: number;
  sensitivity: number;
  microphonePreferences: MicrophonePreferences;
  /** RNNoise, the browser suppressor, or nothing. */
  noiseSuppressionMode: NoiseSuppressionMode;
  /**
 * Volumes saved by NAME: the id changes with each connection.
 */
  volumes: Record<string, ParticipantVolumes>;
  soundNotices: boolean;
  /**
 * Accept the "attention-seeking" (screen shakes and sound plays) coming from others.
 */
  receiveShake: boolean;
  /**
 * Notify you of chat messages and mentions (card or system notification).
 */
  notifications: boolean;
  /**
 * Play the sound when a notification arrives.
 */
  notificationSound: boolean;
  /**
 * Local volume of panel effects (what I hear, mine and others).
 */
  effectsVolume: number;
  extraProtection: boolean;
  /**
 * deviceId chosen; empty is the system default.
 */
  microphoneId: string;
  outputId: string;

  setMuted: (muted: boolean) => void;
  setDeafened: (deafened: boolean, microphoneBefore?: boolean) => void;
  setMasterVolume: (value: number) => void;
  setMicrophoneGain: (value: number) => void;
  setSensitivity: (value: number) => void;
  setPreferences: (change: Partial<MicrophonePreferences>) => void;
  setNoiseSuppressionMode: (mode: NoiseSuppressionMode) => void;
  volumesOf: (name: string) => ParticipantVolumes;
  adjustVolume: (name: string, change: Partial<ParticipantVolumes>) => void;
  setSoundNotices: (active: boolean) => void;
  setReceiveShake: (active: boolean) => void;
  setNotifications: (active: boolean) => void;
  setNotificationSound: (active: boolean) => void;
  setEffectsVolume: (value: number) => void;
  setExtraProtection: (active: boolean) => void;
  setMicrophoneId: (id: string) => void;
  setOutputId: (id: string) => void;
  /** Reload the device-wide fields after another server changed them. */
  hydrateAudio: () => void;
}

export const useAudio = create<AudioState>((set, get) => ({
  // The microphone is turned on: joining a call does not change what the person
  // chose. If you want silence, turn it off — and the choice is valid until the app closes.
  muted: false,
  deafened: false,
  microphoneBeforeDeafening: true,
  masterVolume: readNumber(STORAGE.masterVolume, 1),
  microphoneGain: readNumber(STORAGE.microphoneGain, 1),
  sensitivity: readSensitivity(),
  microphonePreferences: initialPreferences,
  noiseSuppressionMode: initialSuppressionMode,
  volumes: readJson<Record<string, ParticipantVolumes>>(
    STORAGE.volumes,
    {},
  ),
  soundNotices: localStorage.getItem(STORAGE.soundNotices) !== "0",
  effectsVolume: readNumber(STORAGE.effectsVolume, 1),
  receiveShake: localStorage.getItem(STORAGE.receiveShake) !== "0",
  notifications: localStorage.getItem(STORAGE.notifications) !== "0",
  notificationSound: localStorage.getItem(STORAGE.notificationSound) !== "0",
  extraProtection: localStorage.getItem(STORAGE.returnProtection) === "1",
  microphoneId: readText(STORAGE.microphoneId),
  outputId: readText(STORAGE.outputId),

  setMuted: (muted) => set({ muted }),
  setDeafened: (deafened, microphoneBefore) =>
    set((state) => ({
      deafened,
      microphoneBeforeDeafening:
        microphoneBefore ?? state.microphoneBeforeDeafening,
    })),
  setMasterVolume: (masterVolume) => {
    save(STORAGE.masterVolume, String(masterVolume));
    set({ masterVolume });
  },
  setMicrophoneGain: (microphoneGain) => {
    save(STORAGE.microphoneGain, String(microphoneGain));
    set({ microphoneGain });
  },
  setSensitivity: (sensitivity) => {
    save(STORAGE.sensitivity, String(sensitivity));
    set({ sensitivity });
  },
  setPreferences: (change) =>
    set((state) => {
      const microphonePreferences = {
        ...state.microphonePreferences,
        ...change,
        ...(AUDIO_EXPERIMENT.withoutAutoGain
          ? { autoGainControl: false }
          : {}),
      };
      save(STORAGE.microphone, microphonePreferences);
      // The checkbox still exists in a few internal calls; keep the public
      // three-state mode in sync with it.
      const noiseSuppressionMode =
        typeof change.noiseSuppression === "boolean"
          ? change.noiseSuppression
            ? "web"
            : "off"
          : state.noiseSuppressionMode;
      save(STORAGE.microphoneMode, noiseSuppressionMode);
      return { microphonePreferences, noiseSuppressionMode };
    }),
  setNoiseSuppressionMode: (mode) =>
    set((state) => {
      const microphonePreferences = {
        ...state.microphonePreferences,
        noiseSuppression: mode === "web",
      };
      save(STORAGE.microphone, microphonePreferences);
      save(STORAGE.microphoneMode, mode);
      return { noiseSuppressionMode: mode, microphonePreferences };
    }),
  volumesOf: (name) =>
    get().volumes[name] ?? { ...DEFAULTS.volumes },
  adjustVolume: (name, change) =>
    set((state) => {
      const current = state.volumes[name] ?? { ...DEFAULTS.volumes };
      const volumes = { ...state.volumes, [name]: { ...current, ...change } };
      save(STORAGE.volumes, volumes);
      return { volumes };
    }),
  setSoundNotices: (soundNotices) => {
    save(STORAGE.soundNotices, soundNotices ? "1" : "0");
    set({ soundNotices });
  },
  setEffectsVolume: (value) => {
    const effectsVolume = Math.min(2, Math.max(0, value));
    save(STORAGE.effectsVolume, String(effectsVolume));
    set({ effectsVolume });
  },
  setReceiveShake: (receiveShake) => {
    save(STORAGE.receiveShake, receiveShake ? "1" : "0");
    set({ receiveShake });
  },
  setNotifications: (notifications) => {
    save(STORAGE.notifications, notifications ? "1" : "0");
    set({ notifications });
  },
  setNotificationSound: (notificationSound) => {
    save(STORAGE.notificationSound, notificationSound ? "1" : "0");
    set({ notificationSound });
  },
  setExtraProtection: (extraProtection) => {
    save(STORAGE.returnProtection, extraProtection ? "1" : "0");
    set({ extraProtection });
  },
  setMicrophoneId: (microphoneId) => {
    saveOrDelete(STORAGE.microphoneId, microphoneId);
    set({ microphoneId });
  },
  setOutputId: (outputId) => {
    saveOrDelete(STORAGE.outputId, outputId);
    set({ outputId });
  },
  hydrateAudio: () => {
    const microphonePreferences = {
      ...readJson(STORAGE.microphone, { ...DEFAULTS.microphone }),
      ...(AUDIO_EXPERIMENT.withoutAutoGain
        ? { autoGainControl: false }
        : {}),
    };
    set({
      masterVolume: readNumber(STORAGE.masterVolume, 1),
      microphoneGain: readNumber(STORAGE.microphoneGain, 1),
      sensitivity: readSensitivity(),
      microphonePreferences,
      noiseSuppressionMode: suppressionMode(
        readText(STORAGE.microphoneMode) || null,
        microphonePreferences.noiseSuppression,
      ),
      soundNotices: localStorage.getItem(STORAGE.soundNotices) !== "0",
      effectsVolume: readNumber(STORAGE.effectsVolume, 1),
      receiveShake: localStorage.getItem(STORAGE.receiveShake) !== "0",
      extraProtection:
        localStorage.getItem(STORAGE.returnProtection) === "1",
      microphoneId: readText(STORAGE.microphoneId),
      outputId: readText(STORAGE.outputId),
    });
  },
}));
