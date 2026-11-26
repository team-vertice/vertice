import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { AvisoDeReconexao } from "./ReconnectingBanner";

vi.mock("@/lib/runtime", () => ({
  reconectarAgora: vi.fn(),
}));

const runtime = await import("@/lib/runtime");

describe("AvisoDeReconexao", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCall.setState({ connection: "conectado" });
  });

  it("warns while the signaling channel is being re-established", () => {
    useCall.setState({ connection: "reconectando" });
    render(<AvisoDeReconexao />);
    expect(screen.getByTestId("aviso-de-reconexao")).toHaveTextContent(
      "Sem conexão com o servidor. Reconectando…",
    );
  });

  it("lets the person force an attempt without waiting", async () => {
    useCall.setState({ connection: "reconectando" });
    render(<AvisoDeReconexao />);
    await userEvent.click(screen.getByRole("button", { name: "Tentar agora" }));
    expect(runtime.reconectarAgora).toHaveBeenCalledOnce();
  });

  it("stays out of the way when connected", () => {
    render(<AvisoDeReconexao />);
    expect(
      screen.queryByTestId("aviso-de-reconexao"),
    ).not.toBeInTheDocument();
  });
});
