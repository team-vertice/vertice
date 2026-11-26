import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useStreaming } from "@/stores/streaming";
import { LocalPreview } from "./LocalPreview";

const fluxo = { id: "tela-local" } as unknown as MediaStream;
vi.mock("@/lib/runtime", () => ({ myScreenStream: () => fluxo }));

// jsdom does not implement play/pause nor actual window focus.
const play = vi.fn(() => Promise.resolve());
const pause = vi.fn();
let temFoco = true;

beforeEach(() => {
  vi.clearAllMocks();
  temFoco = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => temFoco);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(pause);
  useStreaming.setState({ sharing: true });
});

const desfocar = () => {
  temFoco = false;
  act(() => {
    window.dispatchEvent(new Event("blur"));
  });
};

const focar = () => {
  temFoco = true;
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
};

describe("preview of the share itself", () => {
  it("does not appear when you are not sharing", () => {
    useStreaming.setState({ sharing: false });
    render(<LocalPreview />);
    expect(screen.queryByTestId("local-preview")).not.toBeInTheDocument();
  });

  it("shows an image of what is being shared", () => {
    render(<LocalPreview />);
    const video = screen.getByTestId("local-preview").querySelector("video");
    expect(video?.srcObject).toBe(fluxo);
    expect(play).toHaveBeenCalled();
  });

  it("never reproduces the sound itself, which is already being sent", () => {
    render(<LocalPreview />);
    expect(screen.getByTestId("local-preview").querySelector("video")?.muted).toBe(true);
  });

  it("pauses the image when the window loses focus", () => {
    render(<LocalPreview />);
    desfocar();
    expect(pause).toHaveBeenCalled();
    expect(screen.getByTestId("paused-preview")).toBeInTheDocument();
  });

  it("losing focus doesn't stop sharing", () => {
    render(<LocalPreview />);
    desfocar();
    expect(useStreaming.getState().sharing).toBe(true);
    expect(screen.getByTestId("paused-preview")).toHaveTextContent(
      "você continua compartilhando",
    );
  });

  it("redisplays when focus returns", () => {
    render(<LocalPreview />);
    desfocar();
    play.mockClear();
    focar();
    expect(play).toHaveBeenCalled();
    expect(screen.queryByTestId("paused-preview")).not.toBeInTheDocument();
  });

  it("starts paused if the app opens in the background", () => {
    temFoco = false;
    render(<LocalPreview />);
    expect(screen.getByTestId("paused-preview")).toBeInTheDocument();
    expect(play).not.toHaveBeenCalled();
  });
});
