import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UserAvatar } from "./UserAvatar";

const drawImage = vi.fn();
const clearRect = vi.fn();

class FakeImageDecoder {
  completed = Promise.resolve();
  private selected: unknown = null;
  tracks: {
    ready: Promise<void>;
    readonly selectedTrack: unknown;
  };

  constructor() {
    const decoder = this;
    this.tracks = {
      ready: Promise.resolve().then(() => {
        decoder.selected = {
          frameCount: 2,
          repetitionCount: Infinity,
          frameInfo: () => ({ duration: 1000 }),
        };
      }),
      get selectedTrack() {
        return decoder.selected;
      },
    };
  }

  decode = async () => ({
    image: { duration: 1000, close: vi.fn() },
  });

  close = vi.fn();
}

describe("UserAvatar", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("waits for the GIF track before reading its frames", async () => {
    vi.stubGlobal("ImageDecoder", FakeImageDecoder);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ close: vi.fn() })),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(8),
      })),
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      clearRect,
      drawImage,
    } as unknown as CanvasRenderingContext2D);

    const { container } = render(
      <UserAvatar
        name="Falando"
        avatar="/avatar.gif"
        avatarMime="image/gif"
        speaking
      />,
    );

    await waitFor(() => expect(drawImage).toHaveBeenCalled());
    expect(container.querySelector("canvas")).toBeInTheDocument();
  });
});
