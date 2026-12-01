import { translate } from "./i18n.js";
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
    error: translate("audio.unsupported"),
  }),
  stop: async () => {},
  isRunning: () => false,
};

export function createSystemAudioCapture({ platform, onFrame, onSpawn = () => {} }) {
  if (platform === "win32") return createWindowsSystemAudio({ onFrame, onSpawn });
  if (platform === "linux") return linuxAudio;
  return unsupportedAudio;
}