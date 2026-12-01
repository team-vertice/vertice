// Camera: one local stream and the streams received from each participant.
// Separate from the screen store because the camera lives on the stage card,
// while the screen has its own media board.
import { create } from "zustand";
import {
  DEFAULT_CAMERA_QUALITY,
  type CameraCapabilities,
  type CameraQuality,
} from "@/lib/webrtc/camera-quality";

export interface CameraDevice {
  id: string;
  name: string;
}

interface CameraState {
  /** The camera is on in this session. */
  enabled: boolean;
  /** Local camera stream (video only). */
  local: MediaStream | null;
  /** Remote camera streams by peer id. */
  remoteStreams: Record<string, MediaStream>;
  /** Cameras listed by the browser; empty until the permission exists. */
  devices: CameraDevice[];
  /** Chosen camera; empty means the system default. */
  deviceId: string;
  /** Chosen quality; limited by `capabilities`. */
  quality: CameraQuality;
  /** What the active device can deliver. */
  capabilities: CameraCapabilities | null;
  setLocal: (stream: MediaStream | null) => void;
  setRemote: (peerId: string, stream: MediaStream | null) => void;
  forgetRemote: (peerId: string) => void;
  clearRemoteStreams: () => void;
  setDevices: (devices: CameraDevice[]) => void;
  setDevice: (id: string) => void;
  setQuality: (quality: CameraQuality) => void;
  setCapabilities: (capabilities: CameraCapabilities | null) => void;
}

export const useCamera = create<CameraState>((set) => ({
  enabled: false,
  local: null,
  remoteStreams: {},
  devices: [],
  deviceId: "",
  quality: DEFAULT_CAMERA_QUALITY,
  capabilities: null,
  setLocal: (local) => set({ local, enabled: Boolean(local) }),
  setRemote: (peerId, stream) =>
    set((state) => {
      const remoteStreams = { ...state.remoteStreams };
      if (stream) remoteStreams[peerId] = stream;
      else delete remoteStreams[peerId];
      return { remoteStreams };
    }),
  forgetRemote: (peerId) =>
    set((state) => {
      if (!(peerId in state.remoteStreams)) return state;
      const remoteStreams = { ...state.remoteStreams };
      delete remoteStreams[peerId];
      return { remoteStreams };
    }),
  clearRemoteStreams: () => set({ remoteStreams: {} }),
  setDevices: (devices) => set({ devices }),
  setDevice: (deviceId) => set({ deviceId }),
  setQuality: (quality) => set({ quality }),
  setCapabilities: (capabilities) => set({ capabilities }),
}));
