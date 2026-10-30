import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { VideoRemoto } from "./RemoteVideo";

const fluxo = { id: "remoto" } as unknown as MediaStream;
vi.mock("@/lib/runtime", () => ({ fluxoDaTransmissaoDe: () => fluxo }));

describe("video of the transmitter", () => {
  it("audio from remote stream does not play", () => {
    // Remote audio goes out through the playback graph, which is where the volume lives
    // per person, overall volume and deafness. If <video> also played, the sound
    // would come out twice and his copy would escape all these controls.
    render(
      <VideoRemoto peerId="p1" nome="ana" aoAbrirVolume={() => {}} />,
    );
    const video = screen
      .getByTestId("transmissao-p1")
      .querySelector("video");
    expect(video?.muted).toBe(true);
  });

  it("shows who the stream is from", () => {
    render(<VideoRemoto peerId="p1" nome="ana" aoAbrirVolume={() => {}} />);
    expect(screen.getByTestId("transmissao-p1")).toHaveTextContent(
      "ana está compartilhando",
    );
  });
});
