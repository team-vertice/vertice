import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useChamada } from "@/stores/chamada";
import { MedidorDePing } from "./MedidorDePing";

describe("medidor de ping", () => {
  beforeEach(() =>
    useChamada.setState({ latencia: null, situacao: "conectado" }),
  );

  it("diz que ainda não mediu, em vez de mostrar zero", () => {
    render(<MedidorDePing />);
    expect(screen.getByTestId("ping")).toHaveTextContent("--");
  });

  it("mostra o tempo medido", () => {
    useChamada.setState({ latencia: 42 });
    render(<MedidorDePing />);
    expect(screen.getByTestId("ping")).toHaveTextContent("42 ms");
  });

  it("classifica a qualidade pela faixa", () => {
    const qualidadeDe = (ms: number) => {
      useChamada.setState({ latencia: ms });
      const { unmount } = render(<MedidorDePing />);
      const value = screen.getByTestId("ping").dataset.qualidade;
      unmount();
      return value;
    };
    expect(qualidadeDe(30)).toBe("boa");
    expect(qualidadeDe(150)).toBe("media");
    expect(qualidadeDe(900)).toBe("ruim");
  });

  it("não finge precisão abaixo do milissegundo", () => {
    useChamada.setState({ latencia: 0 });
    render(<MedidorDePing />);
    expect(screen.getByTestId("ping")).toHaveTextContent("<1 ms");
  });

  it("explica o número para quem passar o ponteiro", () => {
    useChamada.setState({ latencia: 42 });
    render(<MedidorDePing />);
    expect(screen.getByTestId("ping")).toHaveAttribute(
      "title",
      "conexão boa — 42 ms até o servidor",
    );
  });

  it("apaga a medida quando a conexão cai, para não mentir", () => {
    useChamada.setState({ latencia: 42, situacao: "reconectando" });
    render(<MedidorDePing />);
    expect(screen.getByTestId("ping").className).toContain("is-parada");
  });
});
