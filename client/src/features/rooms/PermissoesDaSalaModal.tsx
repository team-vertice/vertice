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
  abrirPermissoesDoGrupo,
  apagarSala,
  definirHerancaDaSala,
  definirPermissaoDaSala,
  definirPermissaoDoGrupo,
  fecharPermissoesDaSala,
} from "@/lib/salas/cliente";

interface Props {
  /** Sala aberta; null fecha a tela (a não ser que venha um grupo). */
  code: string | null;
  /** Grupo aberto — as exceções que as salas dele podem herdar. */
  grupo?: { id: string; nome: string } | null;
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
 *
 * A mesma tela serve para o grupo: as exceções dele valem para as salas que
 * escolheram herdar, e as exceções da sala sempre vencem as do grupo.
 */
export function PermissoesDaSalaModal({ code, grupo = null, aoFechar }: Props) {
  const alvoAberto = usePermissoesDeSala((estado) => estado.alvo);
  const permanente = usePermissoesDeSala((estado) => estado.permanente);
  const herdaGrupo = usePermissoesDeSala((estado) => estado.herdaGrupo);
  const grupoDaSala = usePermissoesDeSala((estado) => estado.grupo);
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

  const editandoGrupo = Boolean(grupo);
  const identidade = grupo ? `grupo:${grupo.id}` : code ? `sala:${code}` : null;
  const tipoAberto = grupo ? "grupo" : ("sala" as const);
  const aberto = Boolean(
    identidade &&
      alvoAberto &&
      alvoAberto.tipo === tipoAberto &&
      alvoAberto.id === (grupo ? grupo.id : code),
  );

  useEffect(() => {
    if (!identidade) return;
    setAlvo(ALVO_TODOS);
    setBusca("");
    setConfirmandoApagar(false);
    if (grupo) abrirPermissoesDoGrupo(grupo.id, grupo.nome);
    else if (code) abrirPermissoesDaSala(code);
    return () => fecharPermissoesDaSala();
    // A identidade resume o que muda a tela: sala/grupo e o id da vez.
  }, [identidade]);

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
  // Só faz sentido reclamar de busca sem resultado: servidor sem cargos (modo
  // local) mostra só @todos, e isso não é "nada encontrado".
  const nadaEncontrado =
    Boolean(termo) && cargosVisiveis.length === 0 && membrosVisiveis.length === 0;

  /** Manda a mudança para a sala ou para o grupo, conforme a tela aberta. */
  const definir = (chave: PermissaoDeSala, valor: ValorDePermissao | null) => {
    if (grupo) definirPermissaoDoGrupo(grupo.id, alvo, chave, valor);
    else if (code) definirPermissaoDaSala(code, alvo, chave, valor);
  };

  /** O que o grupo decide para o alvo escolhido — só quando a sala herda. */
  const doGrupo = (chave: PermissaoDeSala): ValorDePermissao | undefined =>
    !editandoGrupo && herdaGrupo ? grupoDaSala?.permissoes?.[alvo]?.[chave] : undefined;

  return (
    <Modal
      titulo={editandoGrupo ? "Permissões do grupo" : "Permissões da sala"}
      eyebrow={editandoGrupo ? grupo?.nome : code ?? undefined}
      descricao={
        editandoGrupo
          ? "O que vale nas salas deste grupo que escolherem herdar. A exceção de cada sala vence a do grupo."
          : "Quem entra e quem conversa aqui. Sem exceção, a sala fica aberta para todos."
      }
      aberto={aberto}
      aoFechar={aoFechar}
      testId="modal-permissoes-da-sala"
      className="permissoes-sala"
      rodape={
        code && !editandoGrupo ? (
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

      {!editandoGrupo && !carregando && (
        <section className="sala-permissoes__heranca" aria-label="Herança do grupo">
          {grupoDaSala ? (
            <>
              <button
                type="button"
                role="switch"
                aria-checked={herdaGrupo}
                aria-label={`Herdar as permissões de ${grupoDaSala.nome}`}
                className={`sala-permissoes__switch${herdaGrupo ? " is-ligado" : ""}`}
                data-testid="sala-herdar-grupo"
                disabled={salvando}
                onClick={() => code && definirHerancaDaSala(code, !herdaGrupo)}
              >
                <span aria-hidden="true" />
              </button>
              <span className="sala-permissoes__heranca-texto">
                <strong>
                  Herdar as permissões de <b>{grupoDaSala.nome}</b>
                </strong>
                <small>
                  {herdaGrupo
                    ? "O que o grupo decide vale aqui. As exceções desta sala vencem as do grupo."
                    : "Desligado: só o que está nesta sala vale. Ligue para valer também o que o grupo decide."}
                </small>
              </span>
              <span
                className={`sala-permissoes__heranca-selo${herdaGrupo ? " is-ativa" : ""}`}
                data-testid="estado-heranca"
              >
                {herdaGrupo ? "herdando" : "à parte"}
              </span>
            </>
          ) : (
            <p className="sala-permissoes__heranca-vazio" data-testid="sem-grupo-para-herdar">
              Esta sala não está em nenhum grupo. Coloque-a em um grupo para poder
              herdar as permissões dele.
            </p>
          )}
        </section>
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
              const herdado = doGrupo(item.chave);
              return (
                <article className="sala-permissoes__cartao" key={item.chave}>
                  <div className="sala-permissoes__cartao-texto">
                    <strong>{item.rotulo}</strong>
                    <small>{item.descricao}</small>
                    {!atual && herdado && (
                      <small
                        className="sala-permissoes__herdado"
                        data-testid={`sala-permissao-${item.chave}-do-grupo`}
                      >
                        Do grupo: {herdado === "permitir" ? "permitir" : "negar"}
                      </small>
                    )}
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
                          onClick={() => definir(item.chave as PermissaoDeSala, valor)}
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
              “negar”. Quando a sala herda o grupo, a exceção da sala vence a do
              grupo. Dono e Administrador não são barrados por aqui.
            </p>
          </section>
        </div>
      )}
    </Modal>
  );
}
