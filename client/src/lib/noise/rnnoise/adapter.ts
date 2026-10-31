import workletUrl from "@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url";
import wasmUrl from "@sapphi-red/web-noise-suppressor/rnnoise.wasm?url";
import simdUrl from "@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url";
import type { NoiseAdapter, NoiseInsert } from "../contract";

type NoiseLibrary = typeof import("@sapphi-red/web-noise-suppressor");

interface Options {
  logger?: Pick<Console, "warn">;
}

/**
 * Adapter for the RNNoise Web Audio worklet. This is the only file that knows
 * the library, the WASM URLs or the worklet asset.
 */
export function createRnnoiseAdapter({
  logger = console,
}: Options = {}): NoiseAdapter {
  let wasm: Promise<ArrayBuffer> | null = null;
  let library: Promise<NoiseLibrary> | null = null;
  const worklets = new WeakMap<AudioContext, Promise<void>>();

  function available(): boolean {
    return (
      typeof AudioContext !== "undefined" &&
      typeof AudioWorkletNode !== "undefined" &&
      "audioWorklet" in AudioContext.prototype &&
      typeof WebAssembly !== "undefined"
    );
  }

  function lib(): Promise<NoiseLibrary> {
    library ??= import("@sapphi-red/web-noise-suppressor").catch((cause) => {
      library = null;
      throw cause;
    });
    return library;
  }

  function binary(): Promise<ArrayBuffer> {
    wasm ??= lib()
      .then(({ loadRnnoise }) => loadRnnoise({ url: wasmUrl, simdUrl }))
      .catch((cause) => {
        wasm = null;
        throw cause;
      });
    return wasm;
  }

  function worklet(context: AudioContext): Promise<void> {
    let loaded = worklets.get(context);
    if (!loaded) {
      loaded = context.audioWorklet.addModule(workletUrl).catch((cause) => {
        worklets.delete(context);
        throw cause;
      });
      worklets.set(context, loaded);
    }
    return loaded;
  }

  return {
    id: "rnnoise",
    available,

    async create(context): Promise<NoiseInsert> {
      const [module, wasmBinary] = await Promise.all([
        lib(),
        binary(),
        worklet(context),
      ]);
      const { RnnoiseWorkletNode } = module;
      const node = new RnnoiseWorkletNode(context, {
        maxChannels: 1,
        wasmBinary,
      });
      let disposed = false;
      return {
        input: node,
        output: node,
        async dispose() {
          if (disposed) return;
          disposed = true;
          try {
            node.destroy();
          } catch (cause) {
            logger.warn("Noise: failed to destroy the RNNoise node:", cause);
          }
          try {
            node.disconnect();
          } catch {
            /* already disconnected */
          }
        },
      };
    },

    async dispose() {
      // The WASM binary and the worklet module can be reused by the next node.
    },
  };
}
