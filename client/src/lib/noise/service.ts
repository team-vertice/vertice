import type {
  NoiseAdapter,
  NoiseCapabilities,
  NoiseInsert,
  NoisePreparation,
  NoiseSuppression,
  NoiseSuppressionMode,
} from "./contract";

interface Options {
  rnnoise: NoiseAdapter | null;
  logger?: Pick<Console, "warn">;
}

export function createNoiseSuppression({
  rnnoise,
  logger = console,
}: Options): NoiseSuppression {
  let active: NoiseInsert | null = null;

  async function disposeActive(): Promise<void> {
    const current = active;
    active = null;
    if (!current) return;
    try {
      await current.dispose();
    } catch (cause) {
      logger.warn("Noise: failed to dispose the suppressor:", cause);
    }
  }

  return {
    capabilities(): NoiseCapabilities {
      return { rnnoise: Boolean(rnnoise?.available()) };
    },

    async prepare(context, requested): Promise<NoisePreparation> {
      await disposeActive();

      if (requested !== "rnnoise") return { mode: requested, insert: null };
      if (!context) return { mode: "web", insert: null, reason: "unavailable" };
      if (!rnnoise?.available())
        return { mode: "web", insert: null, reason: "unavailable" };
      // The RNNoise worklet assumes 48 kHz. Do not feed it another rate and
      // silently degrade the voice; use the browser suppressor instead.
      if (Math.round(context.sampleRate) !== 48_000)
        return { mode: "web", insert: null, reason: "sample-rate" };

      try {
        active = await rnnoise.create(context);
        return { mode: "rnnoise", insert: active };
      } catch (cause) {
        logger.warn("Noise: RNNoise failed to start:", cause);
        return { mode: "web", insert: null, reason: "load-failed" };
      }
    },

    dispose: disposeActive,
  };
}

/** Used by the UI to disable the option before creating any audio graph. */
export function supportsNoiseMode(
  mode: NoiseSuppressionMode,
  rnnoise: NoiseAdapter | null,
): boolean {
  return mode !== "rnnoise" || Boolean(rnnoise?.available());
}
