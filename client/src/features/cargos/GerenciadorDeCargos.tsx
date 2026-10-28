import "./GerenciadorDeCargos.css";
import "@/components/Interruptor.css";
import "@/styles/acoes.css";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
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

const DONO = { cor: "#f0c674" };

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
  const { t } = useTranslation();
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
    <section className="cargos__editor" aria-label={t("roles.editorAria")}>
      <span className="eyebrow">
        {novo ? t("roles.newEyebrow") : t("roles.editingEyebrow")}
      </span>
      <h3>
        {novo ? t("roles.newTitle") : (cargo?.nome ?? t("roles.defaultTitle"))}
      </h3>
      {!podeGerir && (
        <p className="panel-note" data-testid="cargo-sem-permissao">
          {t("roles.cannotEdit")}
        </p>
      )}

      <label htmlFor="cargoNome">{t("roles.name")}</label>
      <input
        id="cargoNome"
        maxLength={32}
        value={nome}
        disabled={!podeGerir}
        data-testid="cargo-nome"
        onChange={(evento) => setNome(evento.target.value)}
      />

      <span className="cargos__rotulo">{t("roles.color")}</span>
      <div
        className="cargos__cores"
        role="group"
        aria-label={t("roles.colorAria")}
      >
        {CORES_DE_CARGO.map((opcao) => (
          <button
            key={opcao}
            type="button"
            className={`cargos__cor${cor === opcao ? " is-ativa" : ""}`}
            style={{ backgroundColor: opcao }}
            aria-label={t("roles.colorOption", { cor: opcao })}
            aria-pressed={cor === opcao}
            disabled={!podeGerir}
            data-testid={`cargo-cor-${opcao}`}
            onClick={() => setCor(opcao)}
          />
        ))}
        <input
          type="color"
          className="cargos__cor-livre"
          aria-label={t("roles.otherColor")}
          value={cor}
          disabled={!podeGerir}
          onChange={(evento) => setCor(evento.target.value)}
        />
      </div>

      <fieldset className="permissoes" disabled={!podeGerir}>
        <legend>{t("roles.permissions")}</legend>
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
              {item.rotuloKey ? t(item.rotuloKey) : item.rotulo}
              <small>
                {item.descricaoKey ? t(item.descricaoKey) : item.descricao}
              </small>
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
          {salvando
            ? t("roles.saving")
            : novo
              ? t("roles.create")
              : t("roles.saveChanges")}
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
                {t("roles.deleteForever")}
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => setConfirmando(false)}
              >
                {t("common.cancel")}
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="secondary-button perigo"
              data-testid="cargo-apagar"
              onClick={() => setConfirmando(true)}
            >
              {t("roles.delete")}
            </button>
          ))}
      </div>
      {cargo?.sistema && (
        <p className="modal-hint">{t("roles.systemHint")}</p>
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
  const { t } = useTranslation();
  const contagem = (id: string) =>
    membros.filter((membro) => membro.cargos.some((c) => c.id === id)).length;
  const gerivel = (cargo: Cargo) => dono || Number(cargo.posicao) < meuCargoMaximo;
  const geriveis = cargos.filter(gerivel);

  return (
    <aside className="cargos__lista" aria-label={t("roles.listAria")}>
      <div className="cargos__lista-topo">
        <span className="cargos__rotulo">{t("roles.tabRoles")}</span>
        {podeCriar && (
          <button
            type="button"
            className="link-button"
            data-testid="cargo-novo"
            onClick={aoNovo}
          >
            {t("roles.new")}
          </button>
        )}
      </div>

      <ul className="cargos__itens" role="list">
        <li className="cargo cargo--dono">
          <span className="cargo__cor" style={{ backgroundColor: DONO.cor }} />
          <span className="cargo__nome">
            <b>{t("roles.owner")}</b>
            <small>{t("roles.aboveAll")}</small>
          </span>
          <span className="cargo__contagem" title={t("roles.ownerTitle")}>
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
                    {t("roles.member", { count: contagem(cargo.id) })}
                  </small>
                </span>
              </button>
              <span className="cargo__acoes">
                <button
                  type="button"
                  className="cargo__mover"
                  aria-label={t("roles.moveUp", { nome: cargo.nome })}
                  disabled={!podeCriar || !podeSubir}
                  data-testid={`cargo-subir-${cargo.id}`}
                  onClick={() => aoMover(cargo.id, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="cargo__mover"
                  aria-label={t("roles.moveDown", { nome: cargo.nome })}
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

      <p className="modal-hint">{t("roles.orderHint")}</p>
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
  const { t } = useTranslation();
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
    <aside className="cargos__membros" aria-label={t("roles.membersAria")}>
      <div className="cargos__lista-topo">
        <span className="cargos__rotulo">{t("roles.members")}</span>
        <span className="cargo__contagem">{membros.length}</span>
      </div>
      <input
        type="search"
        placeholder={t("roles.searchPlaceholder")}
        aria-label={t("roles.searchAria")}
        value={busca}
        data-testid="membro-busca"
        onChange={(evento) => setBusca(evento.target.value)}
      />

      {lista.length === 0 ? (
        <p className="panel-note">{t("roles.noMembers")}</p>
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
                        ? t("roles.owner")
                        : membro.cargos.length
                          ? membro.cargos.map((c) => c.nome).join(" · ")
                          : t("roles.noRole")}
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
                              <small className="membro__acima">
                                {t("roles.aboveYou")}
                              </small>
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
        {podeAtribuir ? t("roles.assignHint") : t("roles.readOnlyHint")}
      </p>
    </aside>
  );
}


interface Props {
  aberto: boolean;
  aoFechar: () => void;
}

export function GerenciadorDeCargos({ aberto, aoFechar }: Props) {
  const { t } = useTranslation();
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
    // The list of members feeds the role count and the Members tab; who
    // You only manage roles and see it in read mode.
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
      titulo={t("roles.title")}
      eyebrow={t("roles.eyebrow")}
      descricao={t("roles.description")}
      aberto
      aoFechar={aoFechar}
      testId="modal-cargos"
      className="modal--cargos"
    >
      <div className="cargos">
        <div
          className="cargos__abas"
          role="tablist"
          aria-label={t("roles.tabsAria")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={aba === "cargos"}
            className={aba === "cargos" ? "is-ativa" : ""}
            data-testid="aba-cargos"
            onClick={() => setAba("cargos")}
          >
            {t("roles.tabRoles")}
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
            {t("roles.tabMembers")}
          </button>
        </div>

        {erro && (
          <p className="cargos__erro" role="alert" data-testid="cargos-erro">
            {erro}
          </p>
        )}

        {carregando && cargos.length === 0 ? (
          <p className="panel-note" data-testid="cargos-carregando">
            {t("roles.loading")}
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
              <p className="panel-note">{t("roles.selectHint")}</p>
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

        <p className="modal-hint cargos__rodape">{t("roles.footer")}</p>
      </div>
    </Modal>
  );
}

