import { createRnnoiseAdapter } from "./rnnoise/adapter";
import { createNoiseSuppression, supportsNoiseMode } from "./service";
import type {
  NoiseCapabilities,
  NoiseInsert,
  NoisePreparation,
  NoiseSuppression,
  NoiseSuppressionMode,
} from "./contract";

export type {
  NoiseCapabilities,
  NoiseInsert,
  NoisePreparation,
  NoiseSuppression,
  NoiseSuppressionMode,
};

const rnnoise = createRnnoiseAdapter();

/** Single service used by the composition layer; UI only sees the public API. */
export const noiseSuppression: NoiseSuppression = createNoiseSuppression({
  rnnoise,
});

/** Whether the RNNoise option can be offered before the first audio graph. */
export const noiseModeAvailable = (mode: NoiseSuppressionMode): boolean =>
  supportsNoiseMode(mode, rnnoise);
