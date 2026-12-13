import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateStatus } from "@/lib/desktop/bridge";
import { UpdateReadyBanner } from "./UpdateReadyBanner";

function mountBridge(status: UpdateStatus) {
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
    const bridge = mountBridge({ estado: "pronta", versao: "2.4.0" });
    (window as unknown as Record<string, unknown>).vertice = bridge;
    render(<UpdateReadyBanner />);

    expect(await screen.findByTestId("update-ready")).toHaveTextContent(
      "Atualização 2.4.0 pronta.",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Reiniciar para atualizar" }),
    );
    expect(bridge.atualizacao.instalar).toHaveBeenCalledOnce();
  });

  it("can be dismissed for the session without installing", async () => {
    const bridge = mountBridge({ estado: "pronta", versao: "2.4.0" });
    (window as unknown as Record<string, unknown>).vertice = bridge;
    render(<UpdateReadyBanner />);

    await userEvent.click(await screen.findByTestId("update-ready-close"));

    expect(screen.queryByTestId("update-ready")).not.toBeInTheDocument();
    expect(bridge.atualizacao.instalar).not.toHaveBeenCalled();
  });

  it("stays hidden while there is nothing to install", async () => {
    (window as unknown as Record<string, unknown>).vertice = mountBridge({
      estado: "baixando",
      versao: "2.4.0",
      percentual: 20,
    });
    render(<UpdateReadyBanner />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(
      screen.queryByTestId("update-ready"),
    ).not.toBeInTheDocument();
  });
});
