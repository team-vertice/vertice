import type { NoiseSuppressionMode } from "@/types/domain";

export type { NoiseSuppressionMode };

/** A stage inserted between the microphone source and the gain node. */
export interface NoiseInsert {
  input: AudioNode;
  output: AudioNode;
  dispose(): Promise<void>;
}

export interface NoiseCapabilities {
  rnnoise: boolean;
}

export interface NoiseAdapter {
  readonly id: "rnnoise";
  available(): boolean;
  create(context: AudioContext): Promise<NoiseInsert>;
  dispose(): Promise<void>;
}

export interface NoisePreparation {
  /** Effective mode: may differ from the requested one after a fallback. */
  mode: NoiseSuppressionMode;
  insert: NoiseInsert | null;
  /** Why the fallback happened, for the caller to translate/notify. */
  reason?: "unavailable" | "sample-rate" | "load-failed";
}

export interface NoiseSuppression {
  capabilities(): NoiseCapabilities;
  prepare(
    context: AudioContext | null,
    mode: NoiseSuppressionMode,
  ): Promise<NoisePreparation>;
  dispose(): Promise<void>;
}
