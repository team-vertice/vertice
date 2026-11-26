import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useCall } from "@/stores/call";
import { MedidorDePing } from "./PingMeter";

describe("medidor de ping", () => {
  beforeEach(() =>
    useCall.setState({ latency: null, connection: "conectado" }),
  );

  it("says it hasn't measured yet, instead of showing zero", () => {
    render(<MedidorDePing />);
    expect(screen.getByTestId("ping")).toHaveTextContent("--");
  });

  it("mostra o tempo medido", () => {
    useCall.setState({ latency: 42 });
    render(<MedidorDePing />);
    expect(screen.getByTestId("ping")).toHaveTextContent("42 ms");
  });

  it("classifies quality by range", () => {
    const qualidadeDe = (ms: number) => {
      useCall.setState({ latency: ms });
      const { unmount } = render(<MedidorDePing />);
      const value = screen.getByTestId("ping").dataset.qualidade;
      unmount();
      return value;
    };
    expect(qualidadeDe(30)).toBe("boa");
    expect(qualidadeDe(150)).toBe("media");
    expect(qualidadeDe(900)).toBe("ruim");
  });

  it("does not pretend to be sub-millisecond accurate", () => {
    useCall.setState({ latency: 0 });
    render(<MedidorDePing />);
    expect(screen.getByTestId("ping")).toHaveTextContent("<1 ms");
  });

  it("explains the number to anyone who passes the pointer", () => {
    useCall.setState({ latency: 42 });
    render(<MedidorDePing />);
    expect(screen.getByTestId("ping")).toHaveAttribute(
      "title",
      "conexão boa — 42 ms até o servidor",
    );
  });

  it("deletes the measurement when the connection drops, so as not to lie", () => {
    useCall.setState({ latency: 42, connection: "reconectando" });
    render(<MedidorDePing />);
    expect(screen.getByTestId("ping").className).toContain("is-parada");
  });
});
