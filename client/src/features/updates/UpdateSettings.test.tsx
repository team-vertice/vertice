import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateStatus } from "@/lib/desktop/bridge";
import { ConfiguracaoDeAtualizacoes } from "./UpdateSettings";

function montarPonte(status: UpdateStatus, extra = {}) {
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

describe("ConfiguracaoDeAtualizacoes", () => {
  beforeEach(() => {
    delete (window as unknown as Record<string, unknown>).vertice;
  });

  it("shows the installed version when there is nothing new", async () => {
    (window as unknown as Record<string, unknown>).vertice = montarPonte({
      estado: "atualizada",
      versaoAtual: "2.3.0",
    });
    render(<ConfiguracaoDeAtualizacoes />);

    expect(await screen.findByTestId("estado-da-atualizacao")).toHaveTextContent(
      "versão mais recente (2.3.0)",
    );
    expect(screen.getByTestId("verificar-atualizacao")).toBeEnabled();
  });

  it("shows progress while downloading", async () => {
    (window as unknown as Record<string, unknown>).vertice = montarPonte({
      estado: "baixando",
      versao: "2.4.0",
      percentual: 42,
    });
    render(<ConfiguracaoDeAtualizacoes />);

    expect(await screen.findByTestId("estado-da-atualizacao")).toHaveTextContent(
      "42%",
    );
    expect(
      (screen.getByRole("progressbar") as HTMLProgressElement).value,
    ).toBe(42);
  });

  it("restarts to install a downloaded update", async () => {
    const ponte = montarPonte({ estado: "pronta", versao: "2.4.0" });
    (window as unknown as Record<string, unknown>).vertice = ponte;
    render(<ConfiguracaoDeAtualizacoes />);

    await userEvent.click(
      await screen.findByTestId("instalar-atualizacao"),
    );
    expect(ponte.atualizacao.instalar).toHaveBeenCalledOnce();
  });

  it("checks again on demand", async () => {
    const ponte = montarPonte({ estado: "atualizada", versaoAtual: "2.3.0" });
    (window as unknown as Record<string, unknown>).vertice = ponte;
    render(<ConfiguracaoDeAtualizacoes />);

    await waitFor(() =>
      expect(ponte.atualizacao.status).toHaveBeenCalledOnce(),
    );
    await userEvent.click(screen.getByTestId("verificar-atualizacao"));
    expect(ponte.atualizacao.verificar).toHaveBeenCalledOnce();
  });

  it("explains that development builds cannot update", async () => {
    (window as unknown as Record<string, unknown>).vertice = montarPonte({
      estado: "indisponivel",
      motivo: "desenvolvimento",
    });
    render(<ConfiguracaoDeAtualizacoes />);

    expect(await screen.findByTestId("estado-da-atualizacao")).toHaveTextContent(
      "apenas no aplicativo instalado",
    );
    expect(screen.getByTestId("verificar-atualizacao")).toBeDisabled();
  });
});
