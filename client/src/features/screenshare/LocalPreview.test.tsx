import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useTransmissao } from "@/stores/streaming";
import { PreviaLocal } from "./LocalPreview";

const fluxo = { id: "tela-local" } as unknown as MediaStream;
vi.mock("@/lib/runtime", () => ({ fluxoDaMinhaTela: () => fluxo }));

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
  useTransmissao.setState({ compartilhando: true });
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
    useTransmissao.setState({ compartilhando: false });
    render(<PreviaLocal />);
    expect(screen.queryByTestId("previa-local")).not.toBeInTheDocument();
  });

  it("shows an image of what is being shared", () => {
    render(<PreviaLocal />);
    const video = screen.getByTestId("previa-local").querySelector("video");
    expect(video?.srcObject).toBe(fluxo);
    expect(play).toHaveBeenCalled();
  });

  it("never reproduces the sound itself, which is already being sent", () => {
    render(<PreviaLocal />);
    expect(screen.getByTestId("previa-local").querySelector("video")?.muted).toBe(true);
  });

  it("pauses the image when the window loses focus", () => {
    render(<PreviaLocal />);
    desfocar();
    expect(pause).toHaveBeenCalled();
    expect(screen.getByTestId("previa-pausada")).toBeInTheDocument();
  });

  it("losing focus doesn't stop sharing", () => {
    render(<PreviaLocal />);
    desfocar();
    expect(useTransmissao.getState().compartilhando).toBe(true);
    expect(screen.getByTestId("previa-pausada")).toHaveTextContent(
      "você continua compartilhando",
    );
  });

  it("redisplays when focus returns", () => {
    render(<PreviaLocal />);
    desfocar();
    play.mockClear();
    focar();
    expect(play).toHaveBeenCalled();
    expect(screen.queryByTestId("previa-pausada")).not.toBeInTheDocument();
  });

  it("starts paused if the app opens in the background", () => {
    temFoco = false;
    render(<PreviaLocal />);
    expect(screen.getByTestId("previa-pausada")).toBeInTheDocument();
    expect(play).not.toHaveBeenCalled();
  });
});
