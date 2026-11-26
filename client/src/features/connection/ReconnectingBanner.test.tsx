import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { ReconnectingBanner } from "./ReconnectingBanner";

vi.mock("@/lib/runtime", () => ({
  reconnectNow: vi.fn(),
}));

const runtime = await import("@/lib/runtime");

describe("ReconnectingBanner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCall.setState({ connection: "conectado" });
  });

  it("warns while the signaling channel is being re-established", () => {
    useCall.setState({ connection: "reconectando" });
    render(<ReconnectingBanner />);
    expect(screen.getByTestId("aviso-de-reconexao")).toHaveTextContent(
      "Sem conexão com o servidor. Reconectando…",
    );
  });

  it("lets the person force an attempt without waiting", async () => {
    useCall.setState({ connection: "reconectando" });
    render(<ReconnectingBanner />);
    await userEvent.click(screen.getByRole("button", { name: "Tentar agora" }));
    expect(runtime.reconnectNow).toHaveBeenCalledOnce();
  });

  it("stays out of the way when connected", () => {
    render(<ReconnectingBanner />);
    expect(
      screen.queryByTestId("aviso-de-reconexao"),
    ).not.toBeInTheDocument();
  });
});
