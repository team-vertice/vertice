import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePermissoesDeSala } from "@/stores/permissoesDeSala";
import type { Cargo } from "@/types/cargos";
import { PermissoesDaSalaModal } from "./PermissoesDaSalaModal";

vi.mock("@/lib/rooms/cliente", () => ({
  abrirPermissoesDaSala: vi.fn(),
  abrirPermissoesDoGrupo: vi.fn(),
  fecharPermissoesDaSala: vi.fn(),
  definirPermissaoDaSala: vi.fn(),
  definirPermissaoDoGrupo: vi.fn(),
  definirHerancaDaSala: vi.fn(),
  apagarSala: vi.fn(),
}));
const salas = await import("@/lib/rooms/cliente");

const membro: Cargo = {
  id: "membro",
  nome: "Membro",
  cor: "#c7f277",
  posicao: 10,
  permissoes: [],
  sistema: true,
};

const VAZIO = {
  alvo: null,
  permanente: false,
  herdaGrupo: false,
  grupo: null,
  carregando: false,
  salvando: false,
  erro: null,
  permissoes: {},
  cargos: [] as Cargo[],
  membros: [],
};

const abrirStore = (extra = {}) =>
  usePermissoesDeSala.setState({
    ...VAZIO,
    alvo: { tipo: "sala", id: "PATIO" },
    cargos: [membro],
    membros: [{ contaId: "c1", usuario: "marina", dono: false }],
    ...extra,
  });

describe("permissões da sala", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePermissoesDeSala.setState({ ...VAZIO });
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
    // The excepted target is marked.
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

  it("liga e desliga a herança do grupo (opção à parte, reversível)", async () => {
    abrirStore({ grupo: { id: "g-voz", nome: "Salas de voz", permissoes: {} } });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    const interruptor = screen.getByTestId("sala-herdar-grupo");
    expect(interruptor).toHaveAttribute("aria-checked", "false");
    await userEvent.click(interruptor);
    expect(salas.definirHerancaDaSala).toHaveBeenCalledWith("PATIO", true);
  });

  it("desligar a herança manda herdar: false", async () => {
    abrirStore({
      herdaGrupo: true,
      grupo: { id: "g-voz", nome: "Salas de voz", permissoes: {} },
    });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(screen.getByTestId("sala-herdar-grupo")).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByTestId("sala-herdar-grupo"));
    expect(salas.definirHerancaDaSala).toHaveBeenCalledWith("PATIO", false);
  });

  it("sala fora de grupo avisa que não há de onde herdar", () => {
    abrirStore({ grupo: null });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(screen.getByTestId("sem-grupo-para-herdar")).toBeInTheDocument();
    expect(screen.queryByTestId("sala-herdar-grupo")).toBeNull();
  });

  it("quando a sala herda, o valor que vem do grupo aparece", () => {
    abrirStore({
      herdaGrupo: true,
      grupo: { id: "g-voz", nome: "Salas de voz", permissoes: { "@all": { conversar: "negar" } } },
    });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(screen.getByTestId("sala-permissao-conversar-do-grupo")).toHaveTextContent(
      /do grupo: negar/i,
    );
  });

  it("no grupo, as mudanças vão para o grupo e não para a sala", async () => {
    usePermissoesDeSala.setState({
      ...VAZIO,
      alvo: { tipo: "grupo", id: "g-voz", nome: "Salas de voz" },
      cargos: [membro],
      membros: [{ contaId: "c1", usuario: "marina", dono: false }],
    });
    render(
      <PermissoesDaSalaModal
        code={null}
        grupo={{ id: "g-voz", nome: "Salas de voz" }}
        aoFechar={() => {}}
      />,
    );
    expect(salas.abrirPermissoesDoGrupo).toHaveBeenCalledWith("g-voz", "Salas de voz");
    // The group screen does not delete the room or offer inheritance.
    expect(screen.queryByTestId("sala-apagar")).toBeNull();
    expect(screen.queryByTestId("sala-herdar-grupo")).toBeNull();
    await userEvent.click(screen.getByTestId("sala-permissao-@all-acessar-negar"));
    expect(salas.definirPermissaoDoGrupo).toHaveBeenCalledWith(
      "g-voz",
      "@all",
      "acessar",
      "negar",
    );
    expect(salas.definirPermissaoDaSala).not.toHaveBeenCalled();
  });
});
