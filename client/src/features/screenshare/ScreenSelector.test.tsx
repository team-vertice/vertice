import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useStreaming } from "@/stores/streaming";
import { ScreenSelector } from "./ScreenSelector";

vi.mock("@/lib/runtime", () => ({ startStreaming: vi.fn() }));
const runtime = await import("@/lib/runtime");

const open = () =>
  useStreaming.getState().openSelector({
    sources: [
      { id: "tela:0", name: "Tela 1", kind: "screen", thumbnail: null, icon: null },
      { id: "janela:7", name: "Editor", kind: "window", thumbnail: null, icon: null },
    ],
    outputs: [{ id: "padrao", name: "Alto-falantes", isDefault: true }],
    audioAvailable: true,
    audioExcludesSelf: true,
    audioMode: "virtual-source",
  });

describe("ScreenSelector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    open();
  });

  it("only shares after choosing a source", async () => {
    render(<ScreenSelector />);
    expect(screen.getByTestId("confirmar-compartilhamento")).toBeDisabled();
    await userEvent.click(screen.getByTestId("fonte-tela:0"));
    await userEvent.click(screen.getByTestId("confirmar-compartilhamento"));
    expect(runtime.startStreaming).toHaveBeenCalledOnce();
  });

  it("the chosen source survives closing the selector", async () => {
    render(<ScreenSelector />);
    await userEvent.click(screen.getByTestId("fonte-tela:0"));
    await userEvent.click(screen.getByTestId("confirmar-compartilhamento"));
    // The transmission starts with the selector already off the screen and still needs
    // to know which source was chosen.
    expect(useStreaming.getState().selectorOpen).toBe(false);
    expect(useStreaming.getState().selectedSource).toBe("tela:0");
  });

  it("tabs separate screens from windows", async () => {
    render(<ScreenSelector />);
    expect(screen.queryByTestId("fonte-janela:7")).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId("aba-window"));
    expect(screen.getByTestId("fonte-janela:7")).toBeInTheDocument();
    expect(screen.queryByTestId("fonte-tela:0")).not.toBeInTheDocument();
  });

  it("changing tabs discards the source that is no longer visible", async () => {
    render(<ScreenSelector />);
    await userEvent.click(screen.getByTestId("fonte-tela:0"));
    await userEvent.click(screen.getByTestId("aba-window"));
    expect(screen.getByTestId("confirmar-compartilhamento")).toBeDisabled();
  });

  it("the chosen quality is saved for the next stream", async () => {
    render(<ScreenSelector />);
    await userEvent.selectOptions(screen.getByTestId("resolucao"), "720");
    expect(useStreaming.getState().quality.altura).toBe(720);
    expect(JSON.parse(localStorage.getItem("vertice-qualidade") ?? "{}").altura).toBe(720);
  });

  it("without system audio there is no output to choose from", () => {
    useStreaming.setState({ withAudio: false });
    render(<ScreenSelector />);
    expect(screen.queryByTestId("saida-de-audio")).not.toBeInTheDocument();
  });
});
