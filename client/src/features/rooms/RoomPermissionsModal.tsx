import "./RoomPermissionsModal.css";
import { useEffect, useMemo, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import {
  TARGET_ALL,
  roleTarget,
  accountTarget,
  ROOM_PERMISSION_CATALOG,
  type RoomPermission,
  type PermissionValue,
} from "@/types/roles";
import { useCall } from "@/stores/call";
import { useRoomPermissions, exceptionValue } from "@/stores/roomPermissions";
import { roleDisplayName } from "@/lib/roles/displayName";
import { isMobileDevice } from "@/lib/device";
import {
  openRoomPermissions,
  openGroupPermissions,
  deleteRoom,
  setRoomInheritance,
  setRoomVpn,
  setRoomPermission,
  setGroupPermission,
  closeRoomPermissions,
} from "@/lib/rooms/client";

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
const VALORES: (PermissionValue | null)[] = [null, "permitir", "negar"];
const APARENCIA = {
  herdar: { rotuloKey: "rooms.permissions.valueInherit", icone: "↺" },
  permitir: { rotuloKey: "rooms.permissions.valueAllow", icone: "✓" },
  negar: { rotuloKey: "rooms.permissions.valueDeny", icone: "✕" },
} as const;

const ALL: Alvo = {
  id: TARGET_ALL,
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
  const alvoAberto = useRoomPermissions((state) => state.alvo);
  const permanente = useRoomPermissions((state) => state.permanente);
  const herdaGrupo = useRoomPermissions((state) => state.herdaGrupo);
  const grupoDaSala = useRoomPermissions((state) => state.grupo);
  const carregando = useRoomPermissions((state) => state.carregando);
  const salvando = useRoomPermissions((state) => state.salvando);
  const error = useRoomPermissions((state) => state.erro);
  const permissions = useRoomPermissions((state) => state.permissoes);
  const catalogo = useRoomPermissions((state) => state.catalogo);
  const sala = useCall((state) =>
    state.salas.find((item) => item.code === code),
  );
  const vpnDisponivel = useCall((state) => state.vpnDisponivel);
  const tipoDaSala = sala?.tipo ?? "voz";
  const [vpnAtivo, setVpnAtivo] = useState(false);
  const [vpnCapacidade, setVpnCapacidade] = useState(8);
  const roles = useRoomPermissions((state) => state.cargos);
  const members = useRoomPermissions((state) => state.membros);
  const [alvo, setAlvo] = useState<string>(TARGET_ALL);
  const [busca, setBusca] = useState("");
  const vpn = sala?.vpn;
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
    setAlvo(TARGET_ALL);
    setBusca("");
    setConfirmandoApagar(false);
    if (grupo) openGroupPermissions(grupo.id, grupo.nome);
    else if (code) openRoomPermissions(code);
    return () => closeRoomPermissions();
    // The identity summarizes what changes the screen: room/group and the id of the turn.
  }, [identidade]);

  useEffect(() => {
    setVpnAtivo(Boolean(vpn?.ativo));
    setVpnCapacidade(vpn?.capacidade || 8);
  }, [vpn?.ativo, vpn?.capacidade, code]);

  const termo = busca.trim().toLowerCase();
  const cargosVisiveis = useMemo(
    () =>
      roles.filter(
        (role) =>
          !termo ||
          roleDisplayName(role, t).toLowerCase().includes(termo),
      ),
    [roles, termo, t],
  );
  const membrosVisiveis = useMemo(
    () => members.filter((member) => !termo || member.userName.toLowerCase().includes(termo)),
    [members, termo],
  );

  const todosOsAlvos = useMemo<Alvo[]>(
    () => [
      ALL,
      ...roles.map((role) => ({
        id: roleTarget(role.id),
        nome: roleDisplayName(role, t),
        detalhe: t("rooms.permissions.targetRole"),
        cor: role.color,
        tipo: "cargo" as const,
      })),
      ...members.map((member) => ({
        id: accountTarget(member.accountId),
        nome: member.userName,
        detalhe: member.owner
          ? t("rooms.permissions.targetOwner")
          : t("rooms.permissions.targetAccount"),
        tipo: "conta" as const,
      })),
    ],
    [roles, members, t],
  );

  const selecionado = todosOsAlvos.find((item) => item.id === alvo) ?? ALL;
  // The server sends the catalog with texts in Portuguese (old contract).
  // When the key is known, the text leaves the client's locale.
  const keys = useMemo(() => {
    const porChave = new Map(
      ROOM_PERMISSION_CATALOG.map((item) => [item.chave, item] as const),
    );
    return (catalogo.length > 0 ? catalogo : ROOM_PERMISSION_CATALOG)
      // A text room has no call: voice keys would be choices without effect. The group
      // screen keeps the whole catalog because its rooms may be of both kinds.
      .filter(
        (item) =>
          Boolean(grupo) ||
          tipoDaSala !== "texto" ||
          (item.categoria ?? porChave.get(item.chave)?.categoria) !== "voz",
      )
      .map((item) => {
        const client = porChave.get(item.chave);
        return {
          chave: item.chave,
          rotulo: client?.rotuloKey ? t(client.rotuloKey) : item.rotulo,
          descricao: client?.descricaoKey
            ? t(client.descricaoKey)
            : item.descricao,
          categoria:
            item.categoria ?? client?.categoria ?? ("geral" as const),
        };
      });
  }, [catalogo, t, grupo, tipoDaSala]);
  const grupos = useMemo(() => {
    const ordem = ["geral", "texto", "voz"] as const;
    return ordem
      .map((categoria) => ({
        categoria,
        itens: keys.filter((item) => item.categoria === categoria),
      }))
      .filter((item) => item.itens.length > 0);
  }, [keys]);
  const quantasExcecoes = Object.keys(permissions?.[alvo] ?? {}).length;
  // It only makes sense to complain about a search without results: server without roles (mode
  // local) only shows @todos, and that is "nothing found".
  const nadaEncontrado =
    Boolean(termo) && cargosVisiveis.length === 0 && membrosVisiveis.length === 0;

  /**
 * Send the change to the room or group, depending on the open screen.
 */
  const set = (key: RoomPermission, value: PermissionValue | null) => {
    if (grupo) setGroupPermission(grupo.id, alvo, key, value);
    else if (code) setRoomPermission(code, alvo, key, value);
  };

  /**
 * What the group decides for the chosen target — only when the room inherits.
 */
  const doGrupo = (key: RoomPermission): PermissionValue | undefined =>
    !editandoGrupo && herdaGrupo ? grupoDaSala?.permissoes?.[alvo]?.[key] : undefined;

  return (
    <Modal
      title={
        editandoGrupo
          ? t("rooms.permissions.titleGroup")
          : t("rooms.permissions.titleRoom")
      }
      eyebrow={editandoGrupo ? grupo?.nome : code ?? undefined}
      description={
        editandoGrupo
          ? t("rooms.permissions.descriptionGroup")
          : t("rooms.permissions.descriptionRoom")
      }
      open={aberto}
      onClose={aoFechar}
      testId="modal-permissoes-da-sala"
      className="permissoes-sala"
      footer={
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
                data-testid="sala-deleteMessage-confirmar"
                onClick={() => deleteRoom(code)}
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
              data-testid="sala-deleteMessage"
              onClick={() => setConfirmandoApagar(true)}
            >
              {t("rooms.permissions.delete")}
            </button>
          )
        ) : undefined
      }
    >
      {error && (
        <p className="cargos__erro" role="alert" data-testid="erro-permissoes-sala">
          {error}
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
                onClick={() => code && setRoomInheritance(code, !herdaGrupo)}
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

      {!editandoGrupo &&
        tipoDaSala === "voz" &&
        vpnDisponivel &&
        Boolean(window.vertice?.vpn) &&
        !isMobileDevice() &&
        (sala?.podeGerenciarRede || sala?.gerenciar) && (
          <section className="sala-permissoes__rede" data-testid="sala-rede">
            <div className="sala-permissoes__rede-cabecalho">
              <div>
                <strong>{t("rooms.permissions.vpnTitle")}</strong>
                <small>{t("rooms.permissions.vpnDescription")}</small>
              </div>
              <span className="sala-permissoes__rede-estado">
                {vpn?.ativo
                  ? t("rooms.permissions.vpnConnected", {
                      conectados: vpn.conectados ?? 0,
                      capacidade: vpn.capacidade,
                    })
                  : t("rooms.permissions.vpnOff")}
              </span>
            </div>

            <label className="panel-check">
              <input
                type="checkbox"
                checked={vpnAtivo}
                data-testid="sala-rede-ativa"
                onChange={(event) => setVpnAtivo(event.target.checked)}
              />
              <span>
                {t("rooms.permissions.vpnEnable")}
                <small>{t("rooms.permissions.vpnEnableHint")}</small>
              </span>
            </label>

            <div className="sala-permissoes__rede-limite">
              <label htmlFor="limite-rede-sala">
                {t("rooms.permissions.vpnLimit")}
              </label>
              <select
                id="limite-rede-sala"
                className="modal-select"
                data-testid="sala-rede-limite"
                value={vpnCapacidade}
                onChange={(event) =>
                  setVpnCapacidade(Number(event.target.value))
                }
              >
                {[2, 3, 4, 5, 6, 7, 8].map((numero) => (
                  <option key={numero} value={numero}>
                    {numero}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="primary-button"
                data-testid="salvar-rede-sala"
                disabled={salvando}
                onClick={() =>
                  code &&
                  setRoomVpn(code, {
                    ativo: vpnAtivo,
                    capacidade: vpnCapacidade,
                  })
                }
              >
                {t("common.save")}
              </button>
            </div>

            <p className="modal-hint">
              {t("rooms.permissions.vpnOnlyDesktop")}
            </p>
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
              onChange={(event) => setBusca(event.target.value)}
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
                alvo={ALL}
                ativo={alvo === ALL.id}
                temExcecao={Boolean(permissions?.[ALL.id])}
                aoSelecionar={() => setAlvo(ALL.id)}
              />

              {cargosVisiveis.length > 0 && (
                <>
                  <p className="sala-permissoes__grupo">
                    {t("rooms.permissions.roles")}{" "}
                    <span>{cargosVisiveis.length}</span>
                  </p>
                  {cargosVisiveis.map((role) => {
                    const id = roleTarget(role.id);
                    return (
                      <BotaoDeAlvo
                        key={id}
                        alvo={{
                          id,
                          nome: roleDisplayName(role, t),
                          detalhe: t("rooms.permissions.targetRole"),
                          cor: role.color,
                          tipo: "cargo",
                        }}
                        ativo={alvo === id}
                        temExcecao={Boolean(permissions?.[id])}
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
                  {membrosVisiveis.map((member) => {
                    const id = accountTarget(member.accountId);
                    return (
                      <BotaoDeAlvo
                        key={id}
                        alvo={{
                          id,
                          nome: member.userName,
                          detalhe: member.owner
                            ? t("rooms.permissions.targetOwner")
                            : t("rooms.permissions.targetAccount"),
                          tipo: "conta",
                        }}
                        ativo={alvo === id}
                        temExcecao={Boolean(permissions?.[id])}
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

            {grupos.map(({ categoria, itens }) => (
              <section
                className="sala-permissoes__grupo"
                key={categoria}
                aria-label={t(`rooms.permissions.categories.${categoria}`)}
              >
                <h4 className="sala-permissoes__categoria">
                  {t(`rooms.permissions.categories.${categoria}`)}
                </h4>
                {itens.map((item) => {
              const atual =
                exceptionValue(permissions, alvo, item.chave as RoomPermission) ?? null;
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
                    {VALORES.map((value) => {
                      const chaveDoTeste = value ?? "herdar";
                      const aparencia = APARENCIA[chaveDoTeste];
                      return (
                        <button
                          key={chaveDoTeste}
                          type="button"
                          data-valor={chaveDoTeste}
                          className={atual === value ? "is-ativo" : ""}
                          aria-pressed={atual === value}
                          disabled={salvando}
                          data-testid={`sala-permissao-${alvo}-${item.chave}-${chaveDoTeste}`}
                          onClick={() => set(item.chave as RoomPermission, value)}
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
              </section>
            ))}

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
