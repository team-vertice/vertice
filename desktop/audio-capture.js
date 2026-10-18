import * as linuxAudio from "./system-audio.js";
import { createWindowsSystemAudio } from "./windows-system-audio.js";

const unsupportedAudio = {
  systemAudioMode: () => "unsupported",
  isAvailable: async () => false,
  canExcludeSelf: async () => false,
  listOutputs: async () => [],
  diagnostico: () => ({ modo: "desconhecido", espelhados: [], ignorados: [] }),
  start: async () => ({
    mode: "unsupported",
    label: null,
    excludesSelf: false,
    error: "Captura de áudio do sistema não suportada nesta plataforma.",
  }),
  stop: async () => {},
  isRunning: () => false,
};

export function createSystemAudioCapture({ platform, onFrame }) {
  if (platform === "win32") return createWindowsSystemAudio({ onFrame });
  if (platform === "linux") return linuxAudio;
  return unsupportedAudio;
}