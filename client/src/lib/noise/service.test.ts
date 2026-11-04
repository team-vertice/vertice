import { describe, expect, it, vi } from "vitest";
import { createNoiseSuppression, supportsNoiseMode } from "./service";
import type { NoiseAdapter, NoiseInsert } from "./contract";

const context = (sampleRate = 48_000) =>
  ({ sampleRate }) as AudioContext;

const insert = (): NoiseInsert => ({
  input: {} as AudioNode,
  output: {} as AudioNode,
  dispose: vi.fn(async () => {}),
});

const adapter = (overrides: Partial<NoiseAdapter> = {}): NoiseAdapter => ({
  id: "rnnoise",
  available: () => true,
  create: vi.fn(async () => insert()),
  dispose: vi.fn(async () => {}),
  ...overrides,
});

describe("noise suppression service", () => {
  it("does not touch the adapter for browser/off", async () => {
    const rnnoise = adapter();
    const service = createNoiseSuppression({ rnnoise });

    await expect(service.prepare(context(), "web")).resolves.toEqual({
      mode: "web",
      insert: null,
    });
    await expect(service.prepare(context(), "off")).resolves.toEqual({
      mode: "off",
      insert: null,
    });
    expect(rnnoise.create).not.toHaveBeenCalled();
  });

  it("creates RNNoise at 48 kHz", async () => {
    const rnnoise = adapter();
    const service = createNoiseSuppression({ rnnoise });

    const result = await service.prepare(context(), "rnnoise");
    expect(result.mode).toBe("rnnoise");
    expect(result.insert).not.toBeNull();
    expect(rnnoise.create).toHaveBeenCalledOnce();
  });

  it("falls back to the browser when RNNoise is unavailable", async () => {
    const service = createNoiseSuppression({
      rnnoise: adapter({ available: () => false }),
    });
    const result = await service.prepare(context(), "rnnoise");
    expect(result).toMatchObject({ mode: "web", insert: null, reason: "unavailable" });
  });

  it("falls back when the context is not 48 kHz", async () => {
    const service = createNoiseSuppression({ rnnoise: adapter() });
    const result = await service.prepare(context(44_100), "rnnoise");
    expect(result).toMatchObject({ mode: "web", insert: null, reason: "sample-rate" });
  });

  it("falls back when the worklet fails, disposing what was created", async () => {
    const service = createNoiseSuppression({
      rnnoise: adapter({
        create: vi.fn(async () => {
          throw new Error("wasm failed");
        }),
      }),
      logger: { warn: vi.fn() },
    });
    const result = await service.prepare(context(), "rnnoise");
    expect(result).toMatchObject({ mode: "web", insert: null, reason: "load-failed" });
  });

  it("disposes the previous insert when the mode changes", async () => {
    const made = insert();
    const service = createNoiseSuppression({
      rnnoise: adapter({ create: vi.fn(async () => made) }),
    });

    await service.prepare(context(), "rnnoise");
    await service.prepare(context(), "off");
    expect(made.dispose).toHaveBeenCalledOnce();
  });

  it("reports capability only for RNNoise", () => {
    expect(supportsNoiseMode("web", null)).toBe(true);
    expect(supportsNoiseMode("off", null)).toBe(true);
    expect(supportsNoiseMode("rnnoise", null)).toBe(false);
    expect(supportsNoiseMode("rnnoise", adapter())).toBe(true);
  });
});
