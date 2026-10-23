import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePermissoesDeSala } from "@/stores/permissoesDeSala";
import type { Cargo } from "@/types/cargos";
import { PermissoesDaSalaModal } from "./PermissoesDaSalaModal";

vi.mock("@/lib/salas/cliente", () => ({
  abrirPermissoesDaSala: vi.fn(),
  fecharPermissoesDaSala: vi.fn(),
  definirPermissaoDaSala: vi.fn(),
  apagarSala: vi.fn(),
}));
const salas = await import("@/lib/salas/cliente");

const membro: Cargo = {
  id: "membro",
  nome: "Membro",
  cor: "#c7f277",
  posicao: 10,
  permissoes: [],
  sistema: true,
};

const abrirStore = (extra = {}) =>
  usePermissoesDeSala.setState({
    code: "PATIO",
    permanente: false,
    carregando: false,
    salvando: false,
    erro: null,
    permissoes: {},
    cargos: [membro],
    membros: [{ contaId: "c1", usuario: "marina", dono: false }],
    ...extra,
  });

describe("permissões da sala", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePermissoesDeSala.setState({
      code: null,
      permanente: false,
      carregando: false,
      salvando: false,
      erro: null,
      permissoes: {},
      cargos: [],
      membros: [],
    });
  });

  it("pede as permissões ao abrir e lista @todos, cargos e contas", () => {
    abrirStore();
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(salas.abrirPermissoesDaSala).toHaveBeenCalledWith("PATIO");
    expect(screen.getByTestId("alvo-@all")).toBeInTheDocument();
    expect(screen.getByTestId("alvo-cargo:membro")).toBeInTheDocument();
    expect(screen.getByTestId("alvo-conta:c1")).toBeInTheDocument();
  });

  it("negar acesso em @todos vai para o servidor com o alvo e a chave", async () => {
    abrirStore();
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("sala-permissao-@all-acessar-negar"));
    expect(salas.definirPermissaoDaSala).toHaveBeenCalledWith(
      "PATIO",
      "@all",
      "acessar",
      "negar",
    );
  });

  it("trocar de alvo muda os controles para aquele cargo", async () => {
    abrirStore({ permissoes: { "@all": { acessar: "negar" } } });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    // O alvo com exceção fica marcado.
    expect(screen.getByTestId("alvo-@all")).toHaveTextContent("•");
    await userEvent.click(screen.getByTestId("alvo-cargo:membro"));
    await userEvent.click(screen.getByTestId("sala-permissao-cargo:membro-conversar-permitir"));
    expect(salas.definirPermissaoDaSala).toHaveBeenCalledWith(
      "PATIO",
      "cargo:membro",
      "conversar",
      "permitir",
    );
  });

  it("«herdar» manda null, que apaga a exceção", async () => {
    abrirStore({ permissoes: { "@all": { acessar: "negar" } } });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("sala-permissao-@all-acessar-herdar"));
    expect(salas.definirPermissaoDaSala).toHaveBeenCalledWith(
      "PATIO",
      "@all",
      "acessar",
      null,
    );
  });

  it("apaga a sala só depois de confirmar", async () => {
    abrirStore();
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("sala-apagar"));
    expect(salas.apagarSala).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId("sala-apagar-confirmar"));
    expect(salas.apagarSala).toHaveBeenCalledWith("PATIO");
  });

  it("sala padrão avisa que não pode ser apagada", () => {
    abrirStore({ permanente: true });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(screen.queryByTestId("sala-apagar")).toBeNull();
    expect(screen.getByTestId("sala-permanente")).toBeInTheDocument();
  });

  it("mostra o erro que o servidor devolveu", () => {
    abrirStore({ erro: "Você não pode gerenciar as permissões desta sala." });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(screen.getByTestId("erro-permissoes-sala")).toHaveTextContent(
      /não pode gerenciar/i,
    );
  });
});
