import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateStatus } from "@/lib/desktop/bridge";
import { UpdateReadyBanner } from "./UpdateReadyBanner";

function montarPonte(status: UpdateStatus) {
  return {
    desktop: true,
    platform: "linux",
    atualizacao: {
      status: vi.fn(async () => status),
      verificar: vi.fn(async () => status),
      instalar: vi.fn(async () => ({ ok: true })),
      aoMudar: vi.fn(() => () => {}),
    },
  };
}

describe("UpdateReadyBanner", () => {
  beforeEach(() => {
    delete (window as unknown as Record<string, unknown>).vertice;
  });

  it("announces a downloaded update and restarts", async () => {
    const ponte = montarPonte({ estado: "pronta", versao: "2.4.0" });
    (window as unknown as Record<string, unknown>).vertice = ponte;
    render(<UpdateReadyBanner />);

    expect(await screen.findByTestId("atualizacao-pronta")).toHaveTextContent(
      "Atualização 2.4.0 pronta.",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Reiniciar para atualizar" }),
    );
    expect(ponte.atualizacao.instalar).toHaveBeenCalledOnce();
  });

  it("stays hidden while there is nothing to install", async () => {
    (window as unknown as Record<string, unknown>).vertice = montarPonte({
      estado: "baixando",
      versao: "2.4.0",
      percentual: 20,
    });
    render(<UpdateReadyBanner />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(
      screen.queryByTestId("atualizacao-pronta"),
    ).not.toBeInTheDocument();
  });
});
