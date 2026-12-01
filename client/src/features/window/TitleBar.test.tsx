import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { version } from "../../../../package.json";
import { TitleBar } from "./TitleBar";

const room = { code: "PATIO", roomName: "Pátio", description: "", icon: "⌁" };

function fakeBridge(appVersion?: string) {
  let avisarMaximizada: (maximizada: boolean) => void = () => {};
  const appWindow = {
    minimizar: vi.fn(),
    alternarMaximizar: vi.fn(),
    fechar: vi.fn(),
    maximizada: vi.fn(async () => false),
    aoMudarMaximizada: (f: (m: boolean) => void) => ((avisarMaximizada = f), () => {}),
  };
  (window as { vertice?: unknown }).vertice = {
    desktop: true,
    platform: "linux",
    appVersion,
    janela: appWindow,
  };
  return { janela: appWindow, maximizar: (m: boolean) => avisarMaximizada(m) };
}

describe("desktop title bar", () => {
  beforeEach(() => useCall.setState({ room: null }));
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
    document.body.classList.remove("with-titlebar");
  });

  it("does not appear in the browser", () => {
    render(<TitleBar />);
    expect(screen.queryByTestId("title-bar")).toBeNull();
    expect(document.body.classList.contains("with-titlebar")).toBe(false);
  });

  it("shows the installed client version and, within a room, its name", () => {
    fakeBridge("2.10.0");
    render(<TitleBar />);
    const bar = screen.getByTestId("title-bar");
    expect(bar).toHaveTextContent("Vértice");
    expect(screen.getByTestId("version-title")).toHaveTextContent("v2.10.0");
    expect(screen.queryByTestId("room-window-title")).toBeNull();
    act(() => useCall.setState({ room: room }));
    expect(screen.getByTestId("room-window-title")).toHaveTextContent("Pátio");
    // Reserve space: the rest of the app drops down to avoid being under the bar.
    expect(document.body.classList.contains("with-titlebar")).toBe(true);
  });

  it("falls back to the bundled version when the bridge has none", () => {
    fakeBridge();
    render(<TitleBar />);
    expect(screen.getByTestId("version-title")).toHaveTextContent(`v${version}`);
  });

  it("buttons minimize, maximize and close; double click maximize", () => {
    const { janela: window } = fakeBridge();
    render(<TitleBar />);
    fireEvent.click(screen.getByRole("button", { name: "Minimizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Maximizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.doubleClick(screen.getByTestId("title-bar-drag"));
    expect(window.minimizar).toHaveBeenCalledTimes(1);
    expect(window.alternarMaximizar).toHaveBeenCalledTimes(2);
    expect(window.fechar).toHaveBeenCalledTimes(1);
  });

  it("maximized, the button becomes restore", async () => {
    const { maximizar } = fakeBridge();
    render(<TitleBar />);
    await act(async () => {});
    act(() => maximizar(true));
    expect(screen.getByRole("button", { name: "Restaurar" })).toBeInTheDocument();
    act(() => maximizar(false));
    expect(screen.getByRole("button", { name: "Maximizar" })).toBeInTheDocument();
  });
});
