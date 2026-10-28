import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { usePessoas } from "@/stores/pessoas";
import type { PessoaDoCanal } from "@/types/signaling";
import { ListaDePessoas } from "./ListaDePessoas";

const PESSOAS: PessoaDoCanal[] = [
  { usuario: "ana", online: true, cargo: { nome: "DJ", cor: "#c7f277" } },
  { contaId: "c1", usuario: "dono", online: true, dono: true, cargo: { nome: "Dono", cor: "#f0c674" } },
  { usuario: "visita", online: true, visitante: true },
  { contaId: "c2", usuario: "zeca", online: false },
];

function montar(pessoas: PessoaDoCanal[] | undefined, extra: { carregando?: boolean; erro?: string } = {}) {
  usePessoas.setState({
    listas: pessoas ? { MURAL: pessoas } : {},
    carregando: extra.carregando ? { MURAL: true } : {},
    erro: extra.erro ? { MURAL: extra.erro } : {},
  });
}

describe("quem enxerga o canal", () => {
  beforeEach(() => usePessoas.setState({ listas: {}, carregando: {}, erro: {} }));

  it("separa online de offline, com o cargo e o visitante", () => {
    montar(PESSOAS);
    render(<ListaDePessoas code="MURAL" />);

    expect(screen.getByRole("region", { name: "Online" })).toHaveTextContent("Online · 3");
    expect(screen.getByRole("region", { name: "Offline" })).toHaveTextContent("Offline · 1");
    expect(screen.getByTestId("pessoa-MURAL-ana")).toHaveAttribute("data-online", "true");
    expect(screen.getByTestId("pessoa-MURAL-ana")).toHaveTextContent("DJ");
    expect(screen.getByTestId("pessoa-MURAL-dono")).toHaveTextContent("Dono");
    expect(screen.getByTestId("pessoa-MURAL-visita")).toHaveTextContent("visitante");
    expect(screen.getByTestId("pessoa-MURAL-zeca")).toHaveAttribute("data-online", "false");
    expect(screen.getByTestId("pessoa-MURAL-zeca")).toHaveTextContent("offline");
  });

  it("mostra o nome de exibição, com o login ao lado quando é outro", () => {
    montar([
      { contaId: "c1", usuario: "marina", exibicao: "Marina Costa", online: true },
      { contaId: "c2", usuario: "zeca", exibicao: "zeca", online: true },
    ]);
    render(<ListaDePessoas code="MURAL" />);

    const comNick = screen.getByTestId("pessoa-MURAL-marina");
    expect(comNick).toHaveTextContent("Marina Costa");
    expect(comNick).toHaveTextContent("@marina");

    // Nickname the same as login: repeating it wouldn't help anyone.
    expect(screen.getByTestId("pessoa-MURAL-zeca")).not.toHaveTextContent("@zeca");
  });

  it("só a seção que tem gente aparece", () => {
    montar([{ usuario: "ana", online: true }]);
    render(<ListaDePessoas code="MURAL" />);
    expect(screen.getByRole("region", { name: "Online" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Offline" })).toBeNull();
  });

  it("diz que está procurando enquanto o servidor não responde", () => {
    montar(undefined, { carregando: true });
    render(<ListaDePessoas code="MURAL" />);
    expect(screen.getByText(/procurando quem enxerga/i)).toBeInTheDocument();
  });

  it("mostra o erro do servidor no lugar da lista", () => {
    montar(undefined, { erro: "Não consegui listar quem vê esta sala." });
    render(<ListaDePessoas code="MURAL" />);
    const painel = screen.getByTestId("pessoas-MURAL");
    expect(painel).toHaveTextContent(/não consegui listar/i);
    expect(painel).not.toHaveTextContent(/online ·/i);
  });
});
