import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServerSetup } from "./ServerSetup";

const url = vi.hoisted(() => ({
  normalizar: vi.fn((valor: string) =>
    valor.trim() ? "https://vertice.devcesar.com" : null,
  ),
  salvar: vi.fn(),
  verificar: vi.fn(
    async (): Promise<"ok" | "invalido" | "tempo"> => "ok",
  ),
}));

vi.mock("@/lib/server-url", () => ({
  normalizarUrlDoServidor: url.normalizar,
  servidorPadrao: () => "https://vertice.devcesar.com",
  salvarServidor: url.salvar,
  verificarServidorVertice: url.verificar,
}));

describe("ServerSetup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    url.normalizar.mockImplementation((valor) =>
      valor.trim() ? "https://vertice.devcesar.com" : null,
    );
    url.verificar.mockResolvedValue("ok");
  });

  it("validates the address, saves it and starts the app", async () => {
    const conectar = vi.fn();
    render(<ServerSetup aoConectar={conectar} />);
    expect(screen.getByTestId<HTMLInputElement>("servidor-inicial").value).toBe(
      "https://vertice.devcesar.com",
    );

    fireEvent.change(screen.getByTestId("servidor-inicial"), {
      target: { value: "vertice.devcesar.com" },
    });
    fireEvent.click(screen.getByTestId("conectar-ao-servidor"));

    await waitFor(() => expect(url.salvar).toHaveBeenCalledOnce());
    expect(url.salvar).toHaveBeenCalledWith("https://vertice.devcesar.com");
    expect(conectar).toHaveBeenCalledOnce();
  });

  it("shows the server refusal without saving", async () => {
    url.verificar.mockResolvedValue("invalido");
    render(<ServerSetup />);
    fireEvent.click(screen.getByTestId("conectar-ao-servidor"));

    expect(await screen.findByTestId("erro-do-servidor")).toHaveTextContent(
      "não respondeu como um servidor Vértice",
    );
    expect(url.salvar).not.toHaveBeenCalled();
  });
});
