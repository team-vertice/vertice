// Camera: one local stream and the streams received from each participant.
// Separate from the screen store because the camera lives on the stage card,
// while the screen has its own media board.
import { create } from "zustand";
import {
  QUALIDADE_PADRAO,
  type CameraCapabilities,
  type CameraQuality,
} from "@/lib/webrtc/camera-quality";

export interface CameraDevice {
  id: string;
  nome: string;
}

interface CameraState {
  /** The camera is on in this session. */
  ligada: boolean;
  /** Local camera stream (video only). */
  local: MediaStream | null;
  /** Remote camera streams by peer id. */
  remotas: Record<string, MediaStream>;
  /** Cameras listed by the browser; empty until the permission exists. */
  dispositivos: CameraDevice[];
  /** Chosen camera; empty means the system default. */
  dispositivoId: string;
  /** Chosen quality; limited by `capacidades`. */
  qualidade: CameraQuality;
  /** What the active device can deliver. */
  capacidades: CameraCapabilities | null;
  definirLocal: (stream: MediaStream | null) => void;
  definirRemota: (peerId: string, stream: MediaStream | null) => void;
  esquecerRemota: (peerId: string) => void;
  limparRemotas: () => void;
  definirDispositivos: (dispositivos: CameraDevice[]) => void;
  definirDispositivo: (id: string) => void;
  definirQualidade: (qualidade: CameraQuality) => void;
  definirCapacidades: (capacidades: CameraCapabilities | null) => void;
}

export const useCamera = create<CameraState>((set) => ({
  ligada: false,
  local: null,
  remotas: {},
  dispositivos: [],
  dispositivoId: "",
  qualidade: QUALIDADE_PADRAO,
  capacidades: null,
  definirLocal: (local) => set({ local, ligada: Boolean(local) }),
  definirRemota: (peerId, stream) =>
    set((state) => {
      const remotas = { ...state.remotas };
      if (stream) remotas[peerId] = stream;
      else delete remotas[peerId];
      return { remotas };
    }),
  esquecerRemota: (peerId) =>
    set((state) => {
      if (!(peerId in state.remotas)) return state;
      const remotas = { ...state.remotas };
      delete remotas[peerId];
      return { remotas };
    }),
  limparRemotas: () => set({ remotas: {} }),
  definirDispositivos: (dispositivos) => set({ dispositivos }),
  definirDispositivo: (dispositivoId) => set({ dispositivoId }),
  definirQualidade: (qualidade) => set({ qualidade }),
  definirCapacidades: (capacidades) => set({ capacidades }),
}));
