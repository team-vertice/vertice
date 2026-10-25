import "./GerenciadorDeCargos.css";
import "@/components/Interruptor.css";
import "@/styles/acoes.css";
import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/Modal";
import {
  CORES_DE_CARGO,
  PERMISSOES,
  podeNoPerfil,
  type Cargo,
  type MembroDoServidor,
  type Perfil,
  type Permissao,
} from "@/types/cargos";
import { useCargos } from "@/stores/cargos";
import { useChamada } from "@/stores/chamada";
import {
  atribuirCargo,
  criarCargo,
  editarCargo,
  listarCargos,
  listarMembros,
  removerCargo,
  reordenarCargos,
  retirarCargo,
} from "@/lib/cargos/cliente";

const DONO = { nome: "Dono", cor: "#f0c674" };

interface EditorProps {
  cargo: Cargo | null;
  novo: boolean;
  perfil: Perfil;
  meuCargoMaximo: number;
  salvando: boolean;
  aoSalvar: (dados: {
    nome: string;
    cor: string;
    permissoes: Permissao[];
  }) => void;
  aoApagar: () => void;
}

function EditorDeCargo({
  cargo,
  novo,
  perfil,
  meuCargoMaximo,
  salvando,
  aoSalvar,
  aoApagar,
}: EditorProps) {
  const [nome, setNome] = useState(cargo?.nome ?? "");
  const [cor, setCor] = useState(cargo?.cor ?? CORES_DE_CARGO[0]);
  const [permissoes, setPermissoes] = useState<Permissao[]>(
    cargo?.permissoes ?? [],
  );
  const [confirmando, setConfirmando] = useState(false);

  const temPermissaoCargos =
    perfil.dono || perfil.permissoes.includes("gerenciar_cargos");
  const podeGerir =
    temPermissaoCargos &&
    (perfil.dono || (cargo ? Number(cargo.posicao) < meuCargoMaximo : true));
  const podeApagar = Boolean(cargo && !cargo.sistema && podeGerir);
  const semNome = nome.trim().length === 0;

  const alternarPermissao = (chave: Permissao, ativo: boolean) =>
    setPermissoes((atuais) =>
      ativo
        ? [...new Set([...atuais, chave])]
        : atuais.filter((item) => item !== chave),
    );

  const permitidaParaMim = (chave: Permissao) =>
    perfil.dono || perfil.permissoes.includes(chave);

  return (
    <section className="cargos__editor" aria-label="Editor do cargo">
      <span className="eyebrow">{novo ? "novo cargo" : "editando"}</span>
      <h3>{novo ? "Novo cargo" : (cargo?.nome ?? "Cargo")}</h3>
      {!podeGerir && (
        <p className="panel-note" data-testid="cargo-sem-permissao">
          Este cargo está no seu nível ou acima: você não pode editá-lo.
        </p>
      )}

      <label htmlFor="cargoNome">Nome</label>
      <input
        id="cargoNome"
        maxLength={32}
        value={nome}
        disabled={!podeGerir}
        data-testid="cargo-nome"
        onChange={(evento) => setNome(evento.target.value)}
      />

      <span className="cargos__rotulo">Cor</span>
      <div className="cargos__cores" role="group" aria-label="Cor do cargo">
        {CORES_DE_CARGO.map((opcao) => (
          <button
            key={opcao}
            type="button"
            className={`cargos__cor${cor === opcao ? " is-ativa" : ""}`}
            style={{ backgroundColor: opcao }}
            aria-label={`Cor ${opcao}`}
            aria-pressed={cor === opcao}
            disabled={!podeGerir}
            data-testid={`cargo-cor-${opcao}`}
            onClick={() => setCor(opcao)}
          />
        ))}
        <input
          type="color"
          className="cargos__cor-livre"
          aria-label="Outra cor"
          value={cor}
          disabled={!podeGerir}
          onChange={(evento) => setCor(evento.target.value)}
        />
      </div>

      <fieldset className="permissoes" disabled={!podeGerir}>
        <legend>Permissões</legend>
        {PERMISSOES.map((item) => (
          <label className="interruptor" key={item.chave}>
            <input
              type="checkbox"
              checked={permissoes.includes(item.chave)}
              disabled={!podeGerir || !permitidaParaMim(item.chave)}
              data-testid={`permissao-${item.chave}`}
              onChange={(evento) =>
                alternarPermissao(item.chave, evento.target.checked)
              }
            />
            <span className="interruptor__texto">
              {item.rotulo}
              <small>{item.descricao}</small>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="cargos__acoes">
        <button
          type="button"
          className="primary-button"
          disabled={!podeGerir || semNome || salvando}
          data-testid="cargo-salvar"
          onClick={() => aoSalvar({ nome: nome.trim(), cor, permissoes })}
        >
          {salvando ? "Salvando…" : novo ? "Criar cargo" : "Salvar alterações"}
        </button>
        {podeApagar &&
          (confirmando ? (
            <span className="cargos__confirmar">
              <button
                type="button"
                className="secondary-button perigo"
                data-testid="cargo-apagar-confirmar"
                onClick={aoApagar}
              >
                Apagar de vez
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => setConfirmando(false)}
              >
                Cancelar
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="secondary-button perigo"
              data-testid="cargo-apagar"
              onClick={() => setConfirmando(true)}
            >
              Apagar cargo
            </button>
          ))}
      </div>
      {cargo?.sistema && (
        <p className="modal-hint">
          Cargo inicial do servidor: pode ser editado, mas não apagado.
        </p>
      )}
    </section>
  );
}

interface ListaProps {
  cargos: Cargo[];
  membros: MembroDoServidor[];
  selecionadoId: string | null;
  meuCargoMaximo: number;
  dono: boolean;
  podeCriar: boolean;
  aoSelecionar: (id: string) => void;
  aoNovo: () => void;
  aoMover: (id: string, direcao: -1 | 1) => void;
}

function ListaDeCargos({
  cargos,
  membros,
  selecionadoId,
  meuCargoMaximo,
  dono,
  podeCriar,
  aoSelecionar,
  aoNovo,
  aoMover,
}: ListaProps) {
  const contagem = (id: string) =>
    membros.filter((membro) => membro.cargos.some((c) => c.id === id)).length;
  const gerivel = (cargo: Cargo) => dono || Number(cargo.posicao) < meuCargoMaximo;
  const geriveis = cargos.filter(gerivel);

  return (
    <aside className="cargos__lista" aria-label="Cargos do servidor">
      <div className="cargos__lista-topo">
        <span className="cargos__rotulo">Cargos</span>
        {podeCriar && (
          <button
            type="button"
            className="link-button"
            data-testid="cargo-novo"
            onClick={aoNovo}
          >
            + Novo
          </button>
        )}
      </div>

      <ul className="cargos__itens" role="list">
        <li className="cargo cargo--dono">
          <span className="cargo__cor" style={{ backgroundColor: DONO.cor }} />
          <span className="cargo__nome">
            <b>{DONO.nome}</b>
            <small>acima de todos</small>
          </span>
          <span className="cargo__contagem" title="Criador do servidor">
            ♛
          </span>
        </li>

        {cargos.map((cargo) => {
          const indice = geriveis.findIndex((item) => item.id === cargo.id);
          const podeSubir = indice > 0;
          const podeDescer = indice >= 0 && indice < geriveis.length - 1;
          return (
            <li
              key={cargo.id}
              className={`cargo${cargo.id === selecionadoId ? " is-selecionado" : ""}`}
              data-testid={`cargo-${cargo.id}`}
            >
              <button
                type="button"
                className="cargo__corpo"
                aria-pressed={cargo.id === selecionadoId}
                onClick={() => aoSelecionar(cargo.id)}
              >
                <span
                  className="cargo__cor"
                  style={{ backgroundColor: cargo.cor }}
                  aria-hidden="true"
                />
                <span className="cargo__nome">
                  <b>{cargo.nome}</b>
                  <small>
                    {contagem(cargo.id)} {contagem(cargo.id) === 1 ? "membro" : "membros"}
                  </small>
                </span>
              </button>
              <span className="cargo__acoes">
                <button
                  type="button"
                  className="cargo__mover"
                  aria-label={`Mover ${cargo.nome} para cima`}
                  disabled={!podeCriar || !podeSubir}
                  data-testid={`cargo-subir-${cargo.id}`}
                  onClick={() => aoMover(cargo.id, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="cargo__mover"
                  aria-label={`Mover ${cargo.nome} para baixo`}
                  disabled={!podeCriar || !podeDescer}
                  data-testid={`cargo-descer-${cargo.id}`}
                  onClick={() => aoMover(cargo.id, 1)}
                >
                  ↓
                </button>
              </span>
            </li>
          );
        })}
      </ul>

      <p className="modal-hint">
        A ordem é a hierarquia: quem está acima gerencia quem está abaixo.
      </p>
    </aside>
  );
}


interface MembrosProps {
  membros: MembroDoServidor[];
  cargos: Cargo[];
  perfil: Perfil;
  meuCargoMaximo: number;
  salvando: boolean;
}

function MembrosDoServidor({
  membros,
  cargos,
  perfil,
  meuCargoMaximo,
  salvando,
}: MembrosProps) {
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const termo = busca.trim().toLowerCase();
  const lista = useMemo(
    () =>
      membros.filter((membro) =>
        `${membro.usuario} ${membro.email ?? ""}`
          .toLowerCase()
          .includes(termo),
      ),
    [membros, termo],
  );

  const podeGerirCargo = (cargo: Cargo) =>
    perfil.dono || Number(cargo.posicao) < meuCargoMaximo;
  const podeAtribuir = podeNoPerfil(perfil, "gerenciar_membros");
  const podeGerirMembro = (membro: MembroDoServidor) =>
    podeAtribuir &&
    !membro.dono &&
    (perfil.dono ||
      Math.max(0, ...membro.cargos.map((cargo) => Number(cargo.posicao))) <
        meuCargoMaximo);

  return (
    <aside className="cargos__membros" aria-label="Membros do servidor">
      <div className="cargos__lista-topo">
        <span className="cargos__rotulo">Membros</span>
        <span className="cargo__contagem">{membros.length}</span>
      </div>
      <input
        type="search"
        placeholder="buscar pessoa"
        aria-label="Buscar membro"
        value={busca}
        data-testid="membro-busca"
        onChange={(evento) => setBusca(evento.target.value)}
      />

      {lista.length === 0 ? (
        <p className="panel-note">Nenhum membro encontrado.</p>
      ) : (
        <ul className="membros" role="list">
          {lista.map((membro) => {
            const gerivel = podeGerirMembro(membro);
            const expandido = aberto === membro.contaId;
            return (
              <li
                key={membro.contaId}
                className="membro"
                data-testid={`membro-${membro.contaId}`}
              >
                <button
                  type="button"
                  className="membro__linha"
                  aria-expanded={expandido}
                  disabled={!gerivel}
                  onClick={() =>
                    setAberto(expandido ? null : membro.contaId)
                  }
                >
                  <span className="avatar avatar-coral" aria-hidden="true">
                    {membro.usuario.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="membro__nome">
                    <b>{membro.usuario}</b>
                    <small>
                      {membro.dono
                        ? "Dono"
                        : membro.cargos.length
                          ? membro.cargos.map((c) => c.nome).join(" · ")
                          : "sem cargo"}
                    </small>
                  </span>
                  <span className="membro__seta" aria-hidden="true">
                    {gerivel ? (expandido ? "▾" : "▸") : "—"}
                  </span>
                </button>

                {expandido && gerivel && (
                  <ul className="membro__cargos" role="list">
                    {cargos.map((cargo) => {
                      const tem = membro.cargos.some((c) => c.id === cargo.id);
                      const gerivelCargo = podeGerirCargo(cargo);
                      return (
                        <li key={cargo.id}>
                          <label className="membro__cargo">
                            <input
                              type="checkbox"
                              checked={tem}
                              disabled={!podeAtribuir || !gerivelCargo || salvando}
                              data-testid={`membro-${membro.contaId}-${cargo.id}`}
                              onChange={(evento) =>
                                evento.target.checked
                                  ? atribuirCargo(membro.contaId, cargo.id)
                                  : retirarCargo(membro.contaId, cargo.id)
                              }
                            />
                            <span
                              className="cargo__cor"
                              style={{ backgroundColor: cargo.cor }}
                              aria-hidden="true"
                            />
                            <span>{cargo.nome}</span>
                            {!gerivelCargo && (
                              <small className="membro__acima">acima de você</small>
                            )}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="modal-hint">
        {podeAtribuir
          ? "Você só pode dar cargos abaixo do seu. As mudanças valem na hora."
          : "Você pode ver os membros, mas não tem permissão para dar cargos."}
      </p>
    </aside>
  );
}


interface Props {
  aberto: boolean;
  aoFechar: () => void;
}

export function GerenciadorDeCargos({ aberto, aoFechar }: Props) {
  const perfil = useChamada((estado) => estado.perfil);
  const modo = useChamada((estado) => estado.modo);
  const {
    cargos,
    membros,
    meuCargoMaximo,
    selecionadoId,
    carregando,
    salvando,
    erro,
  } = useCargos();
  const [aba, setAba] = useState<"cargos" | "membros">("cargos");
  const [criando, setCriando] = useState(false);

  const gerenciaCargos = podeNoPerfil(perfil, "gerenciar_cargos");
  const gerenciaMembros = podeNoPerfil(perfil, "gerenciar_membros");
  const selecionado = cargos.find((cargo) => cargo.id === selecionadoId) ?? null;

  useEffect(() => {
    if (!aberto || modo !== "servidor") return;
    setCriando(false);
    if (!gerenciaCargos && !gerenciaMembros) return;
    listarCargos();
    // A lista de membros alimenta a contagem dos cargos e a aba Membros; quem
    // só gerencia cargos a vê em modo leitura.
    listarMembros();
  }, [aberto, modo, gerenciaCargos, gerenciaMembros]);

  if (!aberto || modo !== "servidor" || !perfil) return null;
  if (!gerenciaCargos && !gerenciaMembros) return null;

  const salvar = (dados: {
    nome: string;
    cor: string;
    permissoes: Permissao[];
  }) => {
    if (criando || !selecionado) {
      criarCargo(dados.nome, dados.cor, dados.permissoes);
      setCriando(false);
      return;
    }
    editarCargo(selecionado.id, {
      nome: dados.nome,
      cor: dados.cor,
      permissoes: dados.permissoes,
    });
  };

  const mover = (id: string, direcao: -1 | 1) => {
    const geriveis = cargos.filter(
      (cargo) => perfil.dono || Number(cargo.posicao) < meuCargoMaximo,
    );
    const indice = geriveis.findIndex((cargo) => cargo.id === id);
    const alvo = indice + direcao;
    if (indice < 0 || alvo < 0 || alvo >= geriveis.length) return;
    const ordenados = [...geriveis];
    const [movido] = ordenados.splice(indice, 1);
    if (!movido) return;
    ordenados.splice(alvo, 0, movido);
    reordenarCargos(ordenados.map((cargo) => cargo.id));
  };

  return (
    <Modal
      titulo="Cargos do servidor"
      eyebrow="hierarquia"
      descricao="Crie cargos, escolha o que cada um pode fazer e dê cargos às pessoas."
      aberto
      aoFechar={aoFechar}
      testId="modal-cargos"
      className="modal--cargos"
    >
      <div className="cargos">
        <div className="cargos__abas" role="tablist" aria-label="Seções">
          <button
            type="button"
            role="tab"
            aria-selected={aba === "cargos"}
            className={aba === "cargos" ? "is-ativa" : ""}
            data-testid="aba-cargos"
            onClick={() => setAba("cargos")}
          >
            Cargos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "membros"}
            className={aba === "membros" ? "is-ativa" : ""}
            disabled={!gerenciaMembros && !gerenciaCargos}
            data-testid="aba-membros"
            onClick={() => {
              setAba("membros");
              listarMembros();
            }}
          >
            Membros
          </button>
        </div>

        {erro && (
          <p className="cargos__erro" role="alert" data-testid="cargos-erro">
            {erro}
          </p>
        )}

        {carregando && cargos.length === 0 ? (
          <p className="panel-note" data-testid="cargos-carregando">
            Carregando cargos…
          </p>
        ) : aba === "cargos" ? (
          <div className="cargos__grade">
            <ListaDeCargos
              cargos={cargos}
              membros={membros}
              selecionadoId={selecionadoId}
              meuCargoMaximo={meuCargoMaximo}
              dono={perfil.dono}
              podeCriar={gerenciaCargos}
              aoSelecionar={(id) => {
                setCriando(false);
                useCargos.getState().selecionar(id);
              }}
              aoNovo={() => {
                setCriando(true);
                useCargos.getState().selecionar(null);
              }}
              aoMover={mover}
            />
            {criando || selecionado ? (
              <EditorDeCargo
                key={criando ? "novo" : (selecionado?.id ?? "vazio")}
                cargo={criando ? null : selecionado}
                novo={criando}
                perfil={perfil}
                meuCargoMaximo={meuCargoMaximo}
                salvando={salvando}
                aoSalvar={salvar}
                aoApagar={() => {
                  if (selecionado) removerCargo(selecionado.id);
                }}
              />
            ) : (
              <p className="panel-note">
                Selecione um cargo para editar ou crie um novo.
              </p>
            )}
          </div>
        ) : (
          <MembrosDoServidor
            membros={membros}
            cargos={cargos}
            perfil={perfil}
            meuCargoMaximo={meuCargoMaximo}
            salvando={salvando}
          />
        )}

        <p className="modal-hint cargos__rodape">
          O Dono fica acima de todos os cargos e não pode ser editado. As
          mudanças valem na hora para quem está conectado.
        </p>
      </div>
    </Modal>
  );
}

