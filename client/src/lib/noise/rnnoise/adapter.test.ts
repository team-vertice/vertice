import { describe, expect, it, vi } from "vitest";
import { duplicateToStereo } from "./adapter";

describe("RNNoise adapter", () => {
  it("sends the mono result to both sides of the stereo chain", () => {
    const output = { connect: vi.fn(), disconnect: vi.fn() } as unknown as AudioNode;
    const node = { connect: vi.fn() } as unknown as AudioNode;
    const context = {
      createChannelMerger: vi.fn(() => output),
    } as unknown as BaseAudioContext;

    expect(duplicateToStereo(context, node)).toBe(output);
    expect(context.createChannelMerger).toHaveBeenCalledWith(2);
    expect(node.connect).toHaveBeenNthCalledWith(1, output, 0, 0);
    expect(node.connect).toHaveBeenNthCalledWith(2, output, 0, 1);
  });
});
