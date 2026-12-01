// Screen sharing: selector state, quality and display mode.
import { create } from "zustand";
import { STORAGE, DEFAULTS } from "@/config";
import type {
  CaptureSource,
  ViewMode,
  Quality,
  AudioOutput,
} from "@/types/domain";

function readQuality(): Quality {
  try {
    const raw = localStorage.getItem(STORAGE.quality);
    return raw
      ? { ...DEFAULTS.quality, ...JSON.parse(raw) }
      : { ...DEFAULTS.quality };
  } catch {
    return { ...DEFAULTS.quality };
  }
}

function readMode(): ViewMode {
  const raw = localStorage.getItem(STORAGE.view);
  if (raw === "spotlight" || raw === "destaque") return "spotlight";
  if (raw === "stream" || raw === "transmissao") return "stream";
  return "grid";
}

interface StreamingState {
  sharing: boolean;
  /**
   * Ids of whoever is currently streaming video.
   */
  streams: string[];
  quality: Quality;
  mode: ViewMode;
  modeChosenByUser: boolean;
  /** Stage moved to its own window (shared state, same connection). */
  stageDetached: boolean;

  selectorOpen: boolean;
  sources: CaptureSource[];
  sourceType: "screen" | "window";
  selectedSource: string | null;
  outputs: AudioOutput[];
  audioAvailable: boolean;
  audioExcludesSelf: boolean;
  audioMode: string;
  withAudio: boolean;
  selectedOutput: string | null;

  setSharing: (active: boolean) => void;
  setStreams: (ids: string[]) => void;
  setQuality: (quality: Quality) => void;
  setMode: (mode: ViewMode, byUser?: boolean) => void;
  detachStage: () => void;
  attachStage: () => void;
  openSelector: (data: {
    sources: CaptureSource[];
    outputs: AudioOutput[];
    audioAvailable: boolean;
    audioExcludesSelf: boolean;
    audioMode: string;
  }) => void;
  closeSelector: () => void;
  selectSource: (id: string) => void;
  setSourceType: (type: "screen" | "window") => void;
  setWithAudio: (active: boolean) => void;
  setOutput: (id: string) => void;
}

export const useStreaming = create<StreamingState>((set) => ({
  sharing: false,
  streams: [],
  quality: readQuality(),
  mode: readMode(),
  modeChosenByUser: false,
  stageDetached: false,

  selectorOpen: false,
  sources: [],
  sourceType: "screen",
  selectedSource: null,
  outputs: [],
  audioAvailable: false,
  audioExcludesSelf: false,
  audioMode: "unknown",
  withAudio: true,
  selectedOutput: null,

  setSharing: (sharing) => set({ sharing }),
  setStreams: (streams) =>
    set((state) => {
      // The first broadcast highlights itself, like on Discord — but
      // a manual choice by the user dictates more.
      if (
        streams.length &&
        !state.modeChosenByUser &&
        state.mode === "grid"
      )
        return { streams, mode: "spotlight" };
      if (!streams.length && state.mode !== "grid")
        return { streams, mode: "grid" };
      return { streams };
    }),
  setQuality: (quality) => {
    try {
      localStorage.setItem(STORAGE.quality, JSON.stringify(quality));
    } catch {
      /*
       * no persistence in private mode
       */
    }
    set({ quality });
  },
  setMode: (mode, byUser = true) => {
    if (byUser) {
      try {
        localStorage.setItem(STORAGE.view, mode);
      } catch {
        /*
         * no persistence in private mode
         */
      }
    }
    set((state) => ({
      mode,
      modeChosenByUser: byUser || state.modeChosenByUser,
    }));
  },
  detachStage: () => set({ stageDetached: true }),
  attachStage: () => set({ stageDetached: false }),
  openSelector: ({ sources, outputs, audioAvailable, audioExcludesSelf, audioMode }) =>
    set({
      selectorOpen: true,
      sources,
      outputs,
      audioAvailable,
      audioExcludesSelf,
      audioMode,
      withAudio: audioAvailable,
      selectedSource: null,
      sourceType: sources.some((source) => source.kind === "screen") ? "screen" : "window",
      selectedOutput: outputs.find((output) => output.isDefault)?.id ?? outputs[0]?.id ?? null,
    }),
  // Closing does not unselect: transmission begins after the selector leaves the
  // screen and still needs to know which source was picked. Whoever cleans is openSelector.
  closeSelector: () => set({ selectorOpen: false }),
  selectSource: (selectedSource) => set({ selectedSource }),
  setSourceType: (sourceType) => set({ sourceType, selectedSource: null }),
  setWithAudio: (withAudio) => set({ withAudio }),
  setOutput: (selectedOutput) => set({ selectedOutput }),
}));
