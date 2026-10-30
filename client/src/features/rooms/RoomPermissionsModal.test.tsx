import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePermissoesDeSala } from "@/stores/roomPermissions";
import type { Cargo } from "@/types/roles";
import { PermissoesDaSalaModal } from "./RoomPermissionsModal";

vi.mock("@/lib/rooms/client", () => ({
  abrirPermissoesDaSala: vi.fn(),
  abrirPermissoesDoGrupo: vi.fn(),
  fecharPermissoesDaSala: vi.fn(),
  definirPermissaoDaSala: vi.fn(),
  definirPermissaoDoGrupo: vi.fn(),
  definirHerancaDaSala: vi.fn(),
  apagarSala: vi.fn(),
}));
const salas = await import("@/lib/rooms/client");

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

describe("room permissions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePermissoesDeSala.setState({ ...VAZIO });
  });

  it("asks for permissions when opening and lists @todos, roles and accounts", () => {
    abrirStore();
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(salas.abrirPermissoesDaSala).toHaveBeenCalledWith("PATIO");
    expect(screen.getByTestId("alvo-@all")).toBeInTheDocument();
    expect(screen.getByTestId("alvo-cargo:membro")).toBeInTheDocument();
    expect(screen.getByTestId("alvo-conta:c1")).toBeInTheDocument();
  });

  it("deny access in @todos goes to the server with the target and key", async () => {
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

  it("changing targets changes the controls for that role", async () => {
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

  it("«inherit» sends null, which deletes the exception", async () => {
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

  it("delete the room only after confirming", async () => {
    abrirStore();
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("sala-deleteMessage"));
    expect(salas.apagarSala).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId("sala-deleteMessage-confirmar"));
    expect(salas.apagarSala).toHaveBeenCalledWith("PATIO");
  });

  it("room default warns that it cannot be deleted", () => {
    abrirStore({ permanente: true });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(screen.queryByTestId("sala-deleteMessage")).toBeNull();
    expect(screen.getByTestId("sala-permanente")).toBeInTheDocument();
  });

  it("shows the error that the server returned", () => {
    abrirStore({ erro: "Você não pode gerenciar as permissões desta sala." });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(screen.getByTestId("erro-permissoes-sala")).toHaveTextContent(
      /não pode gerenciar/i,
    );
  });

  it("turns group inheritance on and off (separate option, reversible)", async () => {
    abrirStore({ grupo: { id: "g-voz", nome: "Salas de voz", permissoes: {} } });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    const interruptor = screen.getByTestId("sala-herdar-grupo");
    expect(interruptor).toHaveAttribute("aria-checked", "false");
    await userEvent.click(interruptor);
    expect(salas.definirHerancaDaSala).toHaveBeenCalledWith("PATIO", true);
  });

  it("turning off inheritance sends inherit: false", async () => {
    abrirStore({
      herdaGrupo: true,
      grupo: { id: "g-voz", nome: "Salas de voz", permissoes: {} },
    });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(screen.getByTestId("sala-herdar-grupo")).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByTestId("sala-herdar-grupo"));
    expect(salas.definirHerancaDaSala).toHaveBeenCalledWith("PATIO", false);
  });

  it("room outside group warns that there is nowhere to inherit from", () => {
    abrirStore({ grupo: null });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(screen.getByTestId("sem-grupo-para-herdar")).toBeInTheDocument();
    expect(screen.queryByTestId("sala-herdar-grupo")).toBeNull();
  });

  it("when the room inherits, the value that comes from the group appears", () => {
    abrirStore({
      herdaGrupo: true,
      grupo: { id: "g-voz", nome: "Salas de voz", permissoes: { "@all": { conversar: "negar" } } },
    });
    render(<PermissoesDaSalaModal code="PATIO" aoFechar={() => {}} />);
    expect(screen.getByTestId("sala-permissao-conversar-do-grupo")).toHaveTextContent(
      /do grupo: negar/i,
    );
  });

  it("in the group, changes go to the group and not to the room", async () => {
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
    expect(screen.queryByTestId("sala-deleteMessage")).toBeNull();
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
