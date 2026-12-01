import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateStatus } from "@/lib/desktop/bridge";
import { UpdateSettings } from "./UpdateSettings";

function mountBridge(status: UpdateStatus, extra = {}) {
  return {
    desktop: true,
    platform: "linux",
    atualizacao: {
      status: vi.fn(async () => status),
      verificar: vi.fn(async () => status),
      instalar: vi.fn(async () => ({ ok: true })),
      aoMudar: vi.fn(() => () => {}),
      ...extra,
    },
  };
}

describe("UpdateSettings", () => {
  beforeEach(() => {
    delete (window as unknown as Record<string, unknown>).vertice;
  });

  it("shows the installed version when there is nothing new", async () => {
    (window as unknown as Record<string, unknown>).vertice = mountBridge({
      estado: "atualizada",
      versaoAtual: "2.3.0",
    });
    render(<UpdateSettings />);

    expect(await screen.findByTestId("update-status")).toHaveTextContent(
      "versão mais recente (2.3.0)",
    );
    expect(screen.getByTestId("check-update")).toBeEnabled();
  });

  it("shows progress while downloading", async () => {
    (window as unknown as Record<string, unknown>).vertice = mountBridge({
      estado: "baixando",
      versao: "2.4.0",
      percentual: 42,
    });
    render(<UpdateSettings />);

    expect(await screen.findByTestId("update-status")).toHaveTextContent(
      "42%",
    );
    expect(
      (screen.getByRole("progressbar") as HTMLProgressElement).value,
    ).toBe(42);
  });

  it("restarts to install a downloaded update", async () => {
    const bridge = mountBridge({ estado: "pronta", versao: "2.4.0" });
    (window as unknown as Record<string, unknown>).vertice = bridge;
    render(<UpdateSettings />);

    await userEvent.click(
      await screen.findByTestId("install-update"),
    );
    expect(bridge.atualizacao.instalar).toHaveBeenCalledOnce();
  });

  it("checks again on demand", async () => {
    const bridge = mountBridge({ estado: "atualizada", versaoAtual: "2.3.0" });
    (window as unknown as Record<string, unknown>).vertice = bridge;
    render(<UpdateSettings />);

    await waitFor(() =>
      expect(bridge.atualizacao.status).toHaveBeenCalledOnce(),
    );
    await userEvent.click(screen.getByTestId("check-update"));
    expect(bridge.atualizacao.verificar).toHaveBeenCalledOnce();
  });

  it("explains that development builds cannot update", async () => {
    (window as unknown as Record<string, unknown>).vertice = mountBridge({
      estado: "indisponivel",
      motivo: "desenvolvimento",
    });
    render(<UpdateSettings />);

    expect(await screen.findByTestId("update-status")).toHaveTextContent(
      "apenas no aplicativo instalado",
    );
    expect(screen.getByTestId("check-update")).toBeDisabled();
  });
});
