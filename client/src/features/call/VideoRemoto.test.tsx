import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { VideoRemoto } from "./VideoRemoto";

const fluxo = { id: "remoto" } as unknown as MediaStream;
vi.mock("@/lib/runtime", () => ({ fluxoDaTransmissaoDe: () => fluxo }));

describe("vídeo de quem transmite", () => {
  it("não toca o áudio do fluxo remoto", () => {
    // O áudio remoto sai pelo grafo de reprodução, que é onde vivem o volume
    // por pessoa, o volume geral e a surdez. Se o <video> também tocasse, o som
    // sairia duas vezes e a cópia dele escaparia de todos esses controles.
    render(
      <VideoRemoto peerId="p1" nome="ana" aoAbrirVolume={() => {}} />,
    );
    const video = screen
      .getByTestId("transmissao-p1")
      .querySelector("video");
    expect(video?.muted).toBe(true);
  });

  it("mostra de quem é a transmissão", () => {
    render(<VideoRemoto peerId="p1" nome="ana" aoAbrirVolume={() => {}} />);
    expect(screen.getByTestId("transmissao-p1")).toHaveTextContent(
      "ana está compartilhando",
    );
  });
});
