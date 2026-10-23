import "./PermissoesDaSalaModal.css";
import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/Modal";
import {
  ALVO_TODOS,
  alvoDeCargo,
  alvoDeConta,
  PERMISSOES_DE_SALA,
  type PermissaoDeSala,
  type ValorDePermissao,
} from "@/types/cargos";
import { usePermissoesDeSala, valorDaExcecao } from "@/stores/permissoesDeSala";
import {
  abrirPermissoesDaSala,
  apagarSala,
  definirPermissaoDaSala,
  fecharPermissoesDaSala,
} from "@/lib/salas/cliente";

interface Props {
  /** Sala aberta; null fecha a tela. */
  code: string | null;
  aoFechar: () => void;
}

interface Alvo {
  id: string;
  nome: string;
  detalhe: string;
  cor?: string;
  tipo: "todos" | "cargo" | "conta";
}

/** null = herdar. É o estado explícito de quem não tem exceção. */
const VALORES: (ValorDePermissao | null)[] = [null, "permitir", "negar"];
const APARENCIA: Record<"herdar" | "permitir" | "negar", { rotulo: string; icone: string }> = {
  herdar: { rotulo: "Herdar", icone: "↺" },
  permitir: { rotulo: "Permitir", icone: "✓" },
  negar: { rotulo: "Negar", icone: "✕" },
};

const TODOS: Alvo = {
  id: ALVO_TODOS,
  nome: "@todos",
  detalhe: "padrão da sala",
  tipo: "todos",
};

function BotaoDeAlvo({
  alvo,
  ativo,
  temExcecao,
  aoSelecionar,
}: {
  alvo: Alvo;
  ativo: boolean;
  temExcecao: boolean;
  aoSelecionar: () => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={ativo}
      className={`sala-permissoes__alvo${ativo ? " is-ativo" : ""}`}
      data-testid={`alvo-${alvo.id}`}
      onClick={aoSelecionar}
    >
      <span
        className={`sala-permissoes__selo${alvo.tipo === "todos" ? " is-todos" : ""}`}
        style={alvo.cor ? { backgroundColor: alvo.cor } : undefined}
        aria-hidden="true"
      >
        {alvo.tipo === "todos" ? "@" : alvo.nome.slice(0, 1).toUpperCase()}
      </span>
      <span className="sala-permissoes__nome">{alvo.nome}</span>
      <span className="sala-permissoes__tipo">{alvo.detalhe}</span>
      {temExcecao && (
        <span className="sala-permissoes__marca" aria-label="tem exceção">
          •
        </span>
      )}
    </button>
  );
}

/**
 * Permissões de uma sala, no estilo do Discord: escolhe-se quem (@todos, um
 * cargo ou uma conta) e o que ele pode fazer ali. Sem escolha, herda o padrão
 * da sala — que é aberto.
 */
export function PermissoesDaSalaModal({ code, aoFechar }: Props) {
  const aberta = usePermissoesDeSala((estado) => estado.code);
  const permanente = usePermissoesDeSala((estado) => estado.permanente);
  const carregando = usePermissoesDeSala((estado) => estado.carregando);
  const salvando = usePermissoesDeSala((estado) => estado.salvando);
  const erro = usePermissoesDeSala((estado) => estado.erro);
  const permissoes = usePermissoesDeSala((estado) => estado.permissoes);
  const catalogo = usePermissoesDeSala((estado) => estado.catalogo);
  const cargos = usePermissoesDeSala((estado) => estado.cargos);
  const membros = usePermissoesDeSala((estado) => estado.membros);
  const [alvo, setAlvo] = useState<string>(ALVO_TODOS);
  const [busca, setBusca] = useState("");
  const [confirmandoApagar, setConfirmandoApagar] = useState(false);

  useEffect(() => {
    if (!code) return;
    setAlvo(ALVO_TODOS);
    setBusca("");
    setConfirmandoApagar(false);
    abrirPermissoesDaSala(code);
    return () => fecharPermissoesDaSala();
  }, [code]);

  const termo = busca.trim().toLowerCase();
  const cargosVisiveis = useMemo(
    () => cargos.filter((cargo) => !termo || cargo.nome.toLowerCase().includes(termo)),
    [cargos, termo],
  );
  const membrosVisiveis = useMemo(
    () => membros.filter((membro) => !termo || membro.usuario.toLowerCase().includes(termo)),
    [membros, termo],
  );

  const todosOsAlvos = useMemo<Alvo[]>(
    () => [
      TODOS,
      ...cargos.map((cargo) => ({
        id: alvoDeCargo(cargo.id),
        nome: cargo.nome,
        detalhe: "cargo",
        cor: cargo.cor,
        tipo: "cargo" as const,
      })),
      ...membros.map((membro) => ({
        id: alvoDeConta(membro.contaId),
        nome: membro.usuario,
        detalhe: membro.dono ? "dono" : "conta",
        tipo: "conta" as const,
      })),
    ],
    [cargos, membros],
  );

  const selecionado = todosOsAlvos.find((item) => item.id === alvo) ?? TODOS;
  const chaves = catalogo.length > 0 ? catalogo : PERMISSOES_DE_SALA;
  const quantasExcecoes = Object.keys(permissoes?.[alvo] ?? {}).length;
  const nadaEncontrado = cargosVisiveis.length === 0 && membrosVisiveis.length === 0;

  return (
    <Modal
      titulo="Permissões da sala"
      eyebrow={code ?? undefined}
      descricao="Quem entra e quem conversa aqui. Sem exceção, a sala fica aberta para todos."
      aberto={Boolean(code) && Boolean(aberta)}
      aoFechar={aoFechar}
      testId="modal-permissoes-da-sala"
      className="permissoes-sala"
      rodape={
        code ? (
          permanente ? (
            <span className="sala-permissoes__rodape-nota" data-testid="sala-permanente">
              Sala padrão: não pode ser apagada.
            </span>
          ) : confirmandoApagar ? (
            <>
              <span className="sala-permissoes__rodape-nota">
                Apagar a sala e o histórico dela?
              </span>
              <button
                type="button"
                className="secondary-button perigo"
                data-testid="sala-apagar-confirmar"
                onClick={() => apagarSala(code)}
              >
                Apagar de vez
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => setConfirmandoApagar(false)}
              >
                Cancelar
              </button>
            </>
          ) : (
            <button
              type="button"
              className="secondary-button perigo"
              data-testid="sala-apagar"
              onClick={() => setConfirmandoApagar(true)}
            >
              Apagar sala
            </button>
          )
        ) : undefined
      }
    >
      {erro && (
        <p className="cargos__erro" role="alert" data-testid="erro-permissoes-sala">
          {erro}
        </p>
      )}

      {carregando ? (
        <div
          className="sala-permissoes__carregando"
          role="status"
          aria-label="Carregando as permissões"
        >
          <span />
          <span />
          <span />
        </div>
      ) : (
        <div className="sala-permissoes">
          <aside className="sala-permissoes__alvos" data-testid="alvos-permissoes-sala">
            <input
              type="search"
              className="sala-permissoes__busca"
              placeholder="Buscar cargo ou pessoa"
              aria-label="Buscar cargo ou pessoa"
              value={busca}
              data-testid="busca-permissoes-sala"
              onChange={(evento) => setBusca(evento.target.value)}
            />
            <div className="sala-permissoes__rolagem" role="listbox" aria-label="Quem">
              <p className="sala-permissoes__grupo">Geral</p>
              <BotaoDeAlvo
                alvo={TODOS}
                ativo={alvo === TODOS.id}
                temExcecao={Boolean(permissoes?.[TODOS.id])}
                aoSelecionar={() => setAlvo(TODOS.id)}
              />

              {cargosVisiveis.length > 0 && (
                <>
                  <p className="sala-permissoes__grupo">
                    Cargos <span>{cargosVisiveis.length}</span>
                  </p>
                  {cargosVisiveis.map((cargo) => {
                    const id = alvoDeCargo(cargo.id);
                    return (
                      <BotaoDeAlvo
                        key={id}
                        alvo={{
                          id,
                          nome: cargo.nome,
                          detalhe: "cargo",
                          cor: cargo.cor,
                          tipo: "cargo",
                        }}
                        ativo={alvo === id}
                        temExcecao={Boolean(permissoes?.[id])}
                        aoSelecionar={() => setAlvo(id)}
                      />
                    );
                  })}
                </>
              )}

              {membrosVisiveis.length > 0 && (
                <>
                  <p className="sala-permissoes__grupo">
                    Pessoas <span>{membrosVisiveis.length}</span>
                  </p>
                  {membrosVisiveis.map((membro) => {
                    const id = alvoDeConta(membro.contaId);
                    return (
                      <BotaoDeAlvo
                        key={id}
                        alvo={{
                          id,
                          nome: membro.usuario,
                          detalhe: membro.dono ? "dono" : "conta",
                          tipo: "conta",
                        }}
                        ativo={alvo === id}
                        temExcecao={Boolean(permissoes?.[id])}
                        aoSelecionar={() => setAlvo(id)}
                      />
                    );
                  })}
                </>
              )}

              {nadaEncontrado && (
                <p className="sala-permissoes__vazio">
                  Nada encontrado com “{busca}”.
                </p>
              )}
            </div>
          </aside>

          <section
            className="sala-permissoes__detalhe"
            aria-label={`Permissões de ${selecionado.nome}`}
          >
            <header className="sala-permissoes__cabecalho">
              <span
                className={`sala-permissoes__avatar${selecionado.tipo === "todos" ? " is-todos" : ""}`}
                style={selecionado.cor ? { backgroundColor: selecionado.cor } : undefined}
                aria-hidden="true"
              >
                {selecionado.tipo === "todos"
                  ? "@"
                  : selecionado.nome.slice(0, 1).toUpperCase()}
              </span>
              <span className="sala-permissoes__identidade">
                <strong>{selecionado.nome}</strong>
                <small>{selecionado.detalhe}</small>
              </span>
              <span className="sala-permissoes__contagem" data-testid="excecoes-do-alvo">
                {quantasExcecoes === 0
                  ? "sem exceção"
                  : `${quantasExcecoes} ${quantasExcecoes === 1 ? "exceção" : "exceções"}`}
              </span>
            </header>

            {chaves.map((item) => {
              const atual =
                valorDaExcecao(permissoes, alvo, item.chave as PermissaoDeSala) ?? null;
              return (
                <article className="sala-permissoes__cartao" key={item.chave}>
                  <div className="sala-permissoes__cartao-texto">
                    <strong>{item.rotulo}</strong>
                    <small>{item.descricao}</small>
                  </div>
                  <div
                    className="sala-permissoes__segmento"
                    role="group"
                    aria-label={item.rotulo}
                  >
                    {VALORES.map((valor) => {
                      const chaveDoTeste = valor ?? "herdar";
                      const aparencia = APARENCIA[chaveDoTeste];
                      return (
                        <button
                          key={chaveDoTeste}
                          type="button"
                          data-valor={chaveDoTeste}
                          className={atual === valor ? "is-ativo" : ""}
                          aria-pressed={atual === valor}
                          disabled={salvando}
                          data-testid={`sala-permissao-${alvo}-${item.chave}-${chaveDoTeste}`}
                          onClick={() =>
                            code &&
                            definirPermissaoDaSala(
                              code,
                              alvo,
                              item.chave as PermissaoDeSala,
                              valor,
                            )
                          }
                        >
                          <span aria-hidden="true">{aparencia.icone}</span>
                          {aparencia.rotulo}
                        </button>
                      );
                    })}
                  </div>
                </article>
              );
            })}

            <p className="sala-permissoes__legenda">
              <strong>Como decide:</strong> a exceção da conta vence a do cargo,
              que vence a de <b>@todos</b>. Entre cargos, “permitir” vence
              “negar”. Dono e Administrador não são barrados por aqui.
            </p>
          </section>
        </div>
      )}
    </Modal>
  );
}
