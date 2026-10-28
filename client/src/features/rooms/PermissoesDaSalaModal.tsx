import "./PermissoesDaSalaModal.css";
import { useEffect, useMemo, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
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
  /**
 * Open room; null closes the screen (unless a group comes).
 */
  code: string | null;
  /**
 * Open group — the exceptions that its rooms can inherit.
 */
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

/**
 * null = inherit. It is the explicit state of someone who has no exception.
 */
const VALORES: (ValorDePermissao | null)[] = [null, "permitir", "negar"];
const APARENCIA = {
  herdar: { rotuloKey: "rooms.permissions.valueInherit", icone: "↺" },
  permitir: { rotuloKey: "rooms.permissions.valueAllow", icone: "✓" },
  negar: { rotuloKey: "rooms.permissions.valueDeny", icone: "✕" },
} as const;

const TODOS: Alvo = {
  id: ALVO_TODOS,
  nome: "@todos",
  detalhe: "",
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
  const { t } = useTranslation();
  const detalhe =
    alvo.tipo === "todos"
      ? t("rooms.permissions.targetDefault")
      : alvo.detalhe;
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
      <span className="sala-permissoes__tipo">{detalhe}</span>
      {temExcecao && (
        <span
          className="sala-permissoes__marca"
          aria-label={t("rooms.permissions.hasException")}
        >
          •
        </span>
      )}
    </button>
  );
}

/**
 * Permissions for a room, Discord style: you choose who (@todos, one
 * role or an account) and what he can do there. No choice, inherit the default
 * of the room — which is open.
 *
 * The same screen works for the group: its exceptions apply to the rooms that
 * they chose to inherit, and the exceptions in the room always win over those in the group.
 */
export function PermissoesDaSalaModal({ code, grupo = null, aoFechar }: Props) {
  const { t } = useTranslation();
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
    // The identity summarizes what changes the screen: room/group and the id of the turn.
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
        detalhe: t("rooms.permissions.targetRole"),
        cor: cargo.cor,
        tipo: "cargo" as const,
      })),
      ...membros.map((membro) => ({
        id: alvoDeConta(membro.contaId),
        nome: membro.usuario,
        detalhe: membro.dono
          ? t("rooms.permissions.targetOwner")
          : t("rooms.permissions.targetAccount"),
        tipo: "conta" as const,
      })),
    ],
    [cargos, membros, t],
  );

  const selecionado = todosOsAlvos.find((item) => item.id === alvo) ?? TODOS;
  // The server sends the catalog with texts in Portuguese (old contract).
  // When the key is known, the text leaves the client's locale.
  const chaves = useMemo(() => {
    const porChave = new Map(
      PERMISSOES_DE_SALA.map((item) => [item.chave, item] as const),
    );
    return (catalogo.length > 0 ? catalogo : PERMISSOES_DE_SALA).map(
      (item) => {
        const cliente = porChave.get(item.chave);
        return {
          chave: item.chave,
          rotulo: cliente?.rotuloKey ? t(cliente.rotuloKey) : item.rotulo,
          descricao: cliente?.descricaoKey
            ? t(cliente.descricaoKey)
            : item.descricao,
        };
      },
    );
  }, [catalogo, t]);
  const quantasExcecoes = Object.keys(permissoes?.[alvo] ?? {}).length;
  // It only makes sense to complain about a search without results: server without roles (mode
  // local) only shows @todos, and that is "nothing found".
  const nadaEncontrado =
    Boolean(termo) && cargosVisiveis.length === 0 && membrosVisiveis.length === 0;

  /**
 * Send the change to the room or group, depending on the open screen.
 */
  const definir = (chave: PermissaoDeSala, valor: ValorDePermissao | null) => {
    if (grupo) definirPermissaoDoGrupo(grupo.id, alvo, chave, valor);
    else if (code) definirPermissaoDaSala(code, alvo, chave, valor);
  };

  /**
 * What the group decides for the chosen target — only when the room inherits.
 */
  const doGrupo = (chave: PermissaoDeSala): ValorDePermissao | undefined =>
    !editandoGrupo && herdaGrupo ? grupoDaSala?.permissoes?.[alvo]?.[chave] : undefined;

  return (
    <Modal
      titulo={
        editandoGrupo
          ? t("rooms.permissions.titleGroup")
          : t("rooms.permissions.titleRoom")
      }
      eyebrow={editandoGrupo ? grupo?.nome : code ?? undefined}
      descricao={
        editandoGrupo
          ? t("rooms.permissions.descriptionGroup")
          : t("rooms.permissions.descriptionRoom")
      }
      aberto={aberto}
      aoFechar={aoFechar}
      testId="modal-permissoes-da-sala"
      className="permissoes-sala"
      rodape={
        code && !editandoGrupo ? (
          permanente ? (
            <span className="sala-permissoes__rodape-nota" data-testid="sala-permanente">
              {t("rooms.permissions.permanent")}
            </span>
          ) : confirmandoApagar ? (
            <>
              <span className="sala-permissoes__rodape-nota">
                {t("rooms.permissions.deleteConfirm")}
              </span>
              <button
                type="button"
                className="secondary-button perigo"
                data-testid="sala-apagar-confirmar"
                onClick={() => apagarSala(code)}
              >
                {t("rooms.permissions.deleteForever")}
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => setConfirmandoApagar(false)}
              >
                {t("common.cancel")}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="secondary-button perigo"
              data-testid="sala-apagar"
              onClick={() => setConfirmandoApagar(true)}
            >
              {t("rooms.permissions.delete")}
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
        <section
          className="sala-permissoes__heranca"
          aria-label={t("rooms.permissions.inheritAria")}
        >
          {grupoDaSala ? (
            <>
              <button
                type="button"
                role="switch"
                aria-checked={herdaGrupo}
                aria-label={t("rooms.permissions.inherit", {
                  grupo: grupoDaSala.nome,
                })}
                className={`sala-permissoes__switch${herdaGrupo ? " is-ligado" : ""}`}
                data-testid="sala-herdar-grupo"
                disabled={salvando}
                onClick={() => code && definirHerancaDaSala(code, !herdaGrupo)}
              >
                <span aria-hidden="true" />
              </button>
              <span className="sala-permissoes__heranca-texto">
                <strong>
                  <Trans
                    i18nKey="rooms.permissions.inheritTitle"
                    values={{ grupo: grupoDaSala.nome }}
                    components={{ b: <b /> }}
                  />
                </strong>
                <small>
                  {herdaGrupo
                    ? t("rooms.permissions.inheritOn")
                    : t("rooms.permissions.inheritOff")}
                </small>
              </span>
              <span
                className={`sala-permissoes__heranca-selo${herdaGrupo ? " is-ativa" : ""}`}
                data-testid="estado-heranca"
              >
                {herdaGrupo
                  ? t("rooms.permissions.inheriting")
                  : t("rooms.permissions.separate")}
              </span>
            </>
          ) : (
            <p
              className="sala-permissoes__heranca-vazio"
              data-testid="sem-grupo-para-herdar"
            >
              {t("rooms.permissions.noGroup")}
            </p>
          )}
        </section>
      )}

      {carregando ? (
        <div
          className="sala-permissoes__carregando"
          role="status"
          aria-label={t("rooms.permissions.loading")}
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
              placeholder={t("rooms.permissions.search")}
              aria-label={t("rooms.permissions.search")}
              value={busca}
              data-testid="busca-permissoes-sala"
              onChange={(evento) => setBusca(evento.target.value)}
            />
            <div
              className="sala-permissoes__rolagem"
              role="listbox"
              aria-label={t("rooms.permissions.who")}
            >
              <p className="sala-permissoes__grupo">
                {t("rooms.permissions.general")}
              </p>
              <BotaoDeAlvo
                alvo={TODOS}
                ativo={alvo === TODOS.id}
                temExcecao={Boolean(permissoes?.[TODOS.id])}
                aoSelecionar={() => setAlvo(TODOS.id)}
              />

              {cargosVisiveis.length > 0 && (
                <>
                  <p className="sala-permissoes__grupo">
                    {t("rooms.permissions.roles")}{" "}
                    <span>{cargosVisiveis.length}</span>
                  </p>
                  {cargosVisiveis.map((cargo) => {
                    const id = alvoDeCargo(cargo.id);
                    return (
                      <BotaoDeAlvo
                        key={id}
                        alvo={{
                          id,
                          nome: cargo.nome,
                          detalhe: t("rooms.permissions.targetRole"),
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
                    {t("rooms.permissions.people")}{" "}
                    <span>{membrosVisiveis.length}</span>
                  </p>
                  {membrosVisiveis.map((membro) => {
                    const id = alvoDeConta(membro.contaId);
                    return (
                      <BotaoDeAlvo
                        key={id}
                        alvo={{
                          id,
                          nome: membro.usuario,
                          detalhe: membro.dono
                            ? t("rooms.permissions.targetOwner")
                            : t("rooms.permissions.targetAccount"),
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
                  {t("rooms.permissions.nothingFound", { busca })}
                </p>
              )}
            </div>
          </aside>

          <section
            className="sala-permissoes__detalhe"
            aria-label={t("rooms.room.permissions", {
              nome: selecionado.nome,
            })}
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
                <small>
                  {selecionado.tipo === "todos"
                    ? t("rooms.permissions.targetDefault")
                    : selecionado.detalhe}
                </small>
              </span>
              <span className="sala-permissoes__contagem" data-testid="excecoes-do-alvo">
                {quantasExcecoes === 0
                  ? t("rooms.permissions.noException")
                  : t("rooms.permissions.exceptions", {
                      count: quantasExcecoes,
                    })}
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
                        {t("rooms.permissions.fromGroup", {
                          valor:
                            herdado === "permitir"
                              ? t("rooms.permissions.allow")
                              : t("rooms.permissions.deny"),
                        })}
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
                          {t(aparencia.rotuloKey)}
                        </button>
                      );
                    })}
                  </div>
                </article>
              );
            })}

            <p className="sala-permissoes__legenda">
              <strong>{t("rooms.permissions.legendLabel")}</strong>{" "}
              <Trans
                i18nKey="rooms.permissions.legend"
                components={{ b: <b /> }}
              />
            </p>
          </section>
        </div>
      )}
    </Modal>
  );
}
