import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { ConnectionLostNotice } from "./ConnectionLostNotice";

vi.mock("@/lib/runtime", () => ({
  reconnectNow: vi.fn(),
}));

const runtime = await import("@/lib/runtime");

function desktopBridge(overrides: Record<string, unknown> = {}) {
  return {
    desktop: true,
    platform: "linux",
    servidor: vi.fn(async () => ({
      emUso: "https://vertice.exemplo.com",
      configurado: "https://vertice.exemplo.com",
      embutido: false,
    })),
    definirServidor: vi.fn(async () => ({ ok: true })),
    iniciarServidorLocal: vi.fn(async () => ({ ok: true })),
    ...overrides,
  };
}

describe("ConnectionLostNotice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCall.setState({ connection: "sem-conexao", incompatibility: null });
    delete (window as unknown as Record<string, unknown>).vertice;
  });

  it("appears when the connection was given up and retries immediately", async () => {
    render(<ConnectionLostNotice />);
    expect(screen.getByTestId("aviso-de-servidor-fora")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Sem conexão com o servidor." }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("reconectar-agora"));
    expect(runtime.reconnectNow).toHaveBeenCalledOnce();
  });

  it("does not replace the incompatibility screen", () => {
    useCall.setState({ incompatibility: "versão diferente" });
    render(<ConnectionLostNotice />);
    expect(
      screen.queryByTestId("aviso-de-servidor-fora"),
    ).not.toBeInTheDocument();
  });

  it("disappears as soon as the server answers again", () => {
    const { rerender } = render(<ConnectionLostNotice />);
    expect(screen.getByTestId("aviso-de-servidor-fora")).toBeInTheDocument();

    act(() => useCall.setState({ connection: "conectado" }));
    rerender(<ConnectionLostNotice />);
    expect(
      screen.queryByTestId("aviso-de-servidor-fora"),
    ).not.toBeInTheDocument();
  });

  it("in the browser only offers retry", () => {
    render(<ConnectionLostNotice />);
    expect(
      screen.queryByTestId("iniciar-servidor-local"),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Esta página foi aberta/)).toBeInTheDocument();
  });

  it("on the desktop starts the embedded server and keeps the remote setting", async () => {
    const ponte = desktopBridge();
    (window as unknown as Record<string, unknown>).vertice = ponte;
    render(<ConnectionLostNotice />);

    await userEvent.click(screen.getByTestId("iniciar-servidor-local"));
    expect(ponte.iniciarServidorLocal).toHaveBeenCalledOnce();
    expect(screen.getByText(/configuração remota continua salva/)).toBeInTheDocument();
  });

  it("does not offer the local server when it is already the one in use", async () => {
    (window as unknown as Record<string, unknown>).vertice = desktopBridge({
      servidor: vi.fn(async () => ({
        emUso: "http://localhost:8080",
        configurado: "https://vertice.exemplo.com",
        embutido: true,
      })),
    });
    render(<ConnectionLostNotice />);

    await waitFor(() =>
      expect(
        screen.queryByTestId("iniciar-servidor-local"),
      ).not.toBeInTheDocument(),
    );
  });

  it("on the desktop changes the address", async () => {
    const ponte = desktopBridge();
    (window as unknown as Record<string, unknown>).vertice = ponte;
    render(<ConnectionLostNotice />);

    await waitFor(() =>
      expect(ponte.servidor).toHaveBeenCalledOnce(),
    );
    await userEvent.click(screen.getByTestId("abrir-troca-de-servidor"));
    const field = screen.getByTestId("endereco-do-servidor");
    await waitFor(() => expect(field).toHaveValue("https://vertice.exemplo.com"));
    await userEvent.clear(field);
    await userEvent.type(field, "https://outro.exemplo.com");
    await userEvent.click(screen.getByTestId("salvar-servidor"));

    expect(ponte.definirServidor).toHaveBeenCalledWith(
      "https://outro.exemplo.com",
    );
  });

  it("shows the bridge error instead of pretending it worked", async () => {
    (window as unknown as Record<string, unknown>).vertice = desktopBridge({
      iniciarServidorLocal: vi.fn(async () => ({ error: "porta ocupada" })),
    });
    render(<ConnectionLostNotice />);

    await userEvent.click(screen.getByTestId("iniciar-servidor-local"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não consegui iniciar o servidor local: porta ocupada",
    );
  });
});
