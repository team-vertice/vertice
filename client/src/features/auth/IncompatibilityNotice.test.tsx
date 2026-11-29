import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateStatus } from "@/lib/desktop/bridge";
import { useCall } from "@/stores/call";
import { IncompatibilityNotice } from "./IncompatibilityNotice";

function bridge(status: UpdateStatus) {
  return {
    desktop: true,
    platform: "linux",
    atualizacao: {
      status: vi.fn(async () => status),
      verificar: vi.fn(async () => ({ ...status, estado: "disponivel" })),
      instalar: vi.fn(async () => ({ ok: true })),
      aoMudar: vi.fn(() => () => {}),
    },
  };
}

describe("IncompatibilityNotice", () => {
  beforeEach(() => {
    useCall.setState({ incompatibility: null });
    delete (window as unknown as Record<string, unknown>).vertice;
  });

  it("offers an update action on the blocking screen", async () => {
    const api = bridge({ estado: "atualizada", versaoAtual: "2.9.2" });
    (window as unknown as Record<string, unknown>).vertice = api;
    useCall.setState({ incompatibility: "versão antiga" });
    render(<IncompatibilityNotice />);

    expect(screen.getByTestId("incompatibility-notice")).toBeInTheDocument();
    await waitFor(() => expect(api.atualizacao.status).toHaveBeenCalledOnce());
    await userEvent.click(screen.getByTestId("update-app"));
    expect(api.atualizacao.verificar).toHaveBeenCalledOnce();
  });

  it("restarts to install an update that is already downloaded", async () => {
    const api = bridge({ estado: "pronta", versao: "2.11.0" });
    (window as unknown as Record<string, unknown>).vertice = api;
    useCall.setState({ incompatibility: "versão antiga" });
    render(<IncompatibilityNotice />);

    await waitFor(() =>
      expect(screen.getByTestId("update-app")).toHaveTextContent(
        "Atualizar e reiniciar",
      ),
    );
    await userEvent.click(screen.getByTestId("update-app"));
    expect(api.atualizacao.instalar).toHaveBeenCalledOnce();
  });
});
