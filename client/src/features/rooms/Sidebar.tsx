import "./Sidebar.css";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as KeyboardEventDoReact,
  type PointerEvent as PointerEventDoReact,
} from "react";
import { useTranslation } from "react-i18next";
import { STORAGE } from "@/config";
import { EtiquetaDeCargo } from "@/features/roles/RoleBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { entrarNaSala } from "@/lib/runtime";
import type { RoomSummary } from "@/types/signaling-internal";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import {
  NO_GROUP,
  groupRooms,
  createGroup,
  fitNewRooms,
  defaultLayout,
  readLayout,
  moveFromGroup,
  moveGroup,
  moveGroupInList,
  moveInList,
  moveRoom,
  removeGroup,
  renameGroup,
  type RoomLayout,
} from "@/lib/rooms/layout";
import { saveGroups } from "@/lib/rooms/groups";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useGroups } from "@/stores/groups";
import { LinhaDaSala, type ArrasteDaSala } from "./RoomRow";
import { SeletorDeStatus } from "./StatusPicker";
import { version } from "../../../../package.json";
import {
  IoColorPaletteOutline,
  IoSettingsOutline,
  IoShieldCheckmarkOutline,
  IoStorefrontOutline,
} from "react-icons/io5";

interface Props {
  aoAbrirConta: () => void;
  /** Open the theme store (Lojinha on a server, Seus temas in local mode). */
  onOpenThemes?: () => void;
  /** Desktop local mode: open the VPN tab (local Nuuvia room). */
  aoAbrirVpn?: () => void;
  aoCriarSala: () => void;
  aoGerenciarSala: (codigo: string) => void;
  /**
   * Group permissions — those that its rooms can inherit.
   */
  aoGerenciarGrupo: (grupo: { id: string; nome: string }) => void;
  /** Brand click: opens the welcome screen, without leaving the voice call. */
  aoInicio?: () => void;
  /** Any room/channel choice leaves the welcome screen. */
  aoAbrirSala?: () => void;
  /** Mobile drawer: open state and close action. */
  abertaNoCelular?: boolean;
  aoFecharMenu?: () => void;
}

/**
 * Collected groups: this is the preference of the viewer, not the server.
 */
function lerGruposRecolhidos(): Record<string, boolean> {
  try {
    const lidos = JSON.parse(
      localStorage.getItem(STORAGE.collapsedGroups) ?? "{}",
    ) as Record<string, unknown> | null;
    if (!lidos || typeof lidos !== "object" || Array.isArray(lidos)) return {};
    const recolhidos: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(lidos))
      if (value === true) recolhidos[key] = true;
    return recolhidos;
  } catch {
    return {};
  }
}

/**
 * Rooms whose list of participants was collected; saved to survive reloading.
 */
function lerRecolhidas(): string[] {
  try {
    const lidas = JSON.parse(
      localStorage.getItem(STORAGE.collapsedParticipants) ?? "[]",
    );
    return Array.isArray(lidas)
      ? lidas.filter((c): c is string => typeof c === "string")
      : [];
  } catch {
    return [];
  }
}

export function BarraLateral({
  aoAbrirConta,
  onOpenThemes,
  aoAbrirVpn,
  aoCriarSala,
  aoGerenciarSala,
  aoGerenciarGrupo,
  aoInicio,
  aoAbrirSala,
  abertaNoCelular = false,
  aoFecharMenu,
}: Props) {
  const { t } = useTranslation();
  const {
    salas: rooms,
    sala: room,
    salaDeTexto,
    nome: name,
    meuId,
    perfil,
    modo,
    conta: account,
  } = useCall();
  const lendoDeFora = useChat((state) => state.deFora);
  const codigoLido = useChat((state) => state.sala);
  const {
    layout: layoutDoServidor,
    podeEditar: podeEditarNoServidor,
    recebido,
  } = useGroups();
  const [codigo, setCodigo] = useState("");
  const [recolhidas, setRecolhidas] = useState<string[]>(lerRecolhidas);
  const [recolhidos, setRecolhidos] =
    useState<Record<string, boolean>>(lerGruposRecolhidos);
  // While the server did not respond, the local cache (and the right that the
  // profile already counts); Afterwards, the server is in charge.
  const [layout, setLayout] = useState<RoomLayout | null>(
    () => layoutDoServidor ?? readLayout(),
  );
  const [arrastando, setArrastando] = useState<string | null>(null);
  // Group being dragged (entire header moves, not rooms).
  const [movendoGrupo, setMovendoGrupo] = useState<string | null>(null);
  const arrasteDoGrupo = useRef<{
    id: string;
    inicio: number;
    moveu: boolean;
  } | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [nomeEmEdicao, setNomeEmEdicao] = useState("");
  const arraste = useRef<{
    codigo: string;
    inicio: number;
    moveu: boolean;
  } | null>(null);
  // Dragging changes the layout several times; the server only receives it at the end.
  const layoutEmUso = useRef<RoomLayout | null>(null);

  // Before the server's response: in local mode, the account created in the app applies
  // (guest does not organize); in server mode, Owner/Administrator.
  const podeEditar = recebido
    ? podeEditarNoServidor
    : modo === "local"
      ? account
      : Boolean(perfil?.owner || perfil?.permissions?.includes("administrador"));
  const podeMoverMembros = Boolean(
    perfil?.owner ||
      perfil?.permissions?.includes("administrador") ||
      perfil?.permissions?.includes("mover_membros"),
  );

  // New server layout (login, someone else editing) replaces location.
  useEffect(() => {
    if (layoutDoServidor) setLayout(layoutDoServidor);
  }, [layoutDoServidor]);

  // First opening with rooms: two groups (voice and text) as a starting point.
  useEffect(() => {
    if (layout || !rooms.length) return;
    setLayout(defaultLayout(rooms));
  }, [layout, rooms]);

  // The server without groups (first time, or the guest who became an account now
  // can organize): whoever organizes sends what is already on the screen. Without this the
  // server is left without any layout — and the group, which holds the permissions
  // inheritable, would not exist there.
  useEffect(() => {
    if (!recebido || layoutDoServidor || !layout || !podeEditar) return;
    saveGroups(layout);
  }, [recebido, layoutDoServidor, layout, podeEditar]);

  useEffect(() => {
    layoutEmUso.current = layout;
  }, [layout]);

  // Room that appeared later — created or released by permission — is left without a group.
  // Only those who edit record this: for others, the screen already shows "No group".
  useEffect(() => {
    if (!layout || !podeEditar) return;
    const encaixado = fitNewRooms(layout, rooms);
    if (encaixado === layout) return;
    setLayout(encaixado);
    saveGroups(encaixado);
  }, [layout, rooms, podeEditar]);

  const montado = groupRooms(layout ?? { grupos: [], soltas: [] }, rooms);

  /**
   * Change made by the editor: it is valid on the screen and goes to the server.
   */
  const change = (mudanca: (atual: RoomLayout) => RoomLayout) => {
    if (!podeEditar) return;
    const next = layout ? mudanca(layout) : layout;
    if (!next || next === layout) return;
    setLayout(next);
    saveGroups(next);
  };

  const alternarGrupo = (id: string) =>
    setRecolhidos((atual) => {
      const next = { ...atual, [id]: !atual[id] };
      try {
        localStorage.setItem(STORAGE.collapsedGroups, JSON.stringify(next));
      } catch {
        /*
         * private mode: valid only in this session
         */
      }
      return next;
    });

  const alternarRecolhida = (room: string) => {
    const proximas = recolhidas.includes(room)
      ? recolhidas.filter((c) => c !== room)
      : [...recolhidas, room];
    setRecolhidas(proximas);
    try {
      localStorage.setItem(
        STORAGE.collapsedParticipants,
        JSON.stringify(proximas),
      );
    } catch {
      /*
       * private mode: valid only in this session
       */
    }
  };

  const entrarPorCodigo = (event: FormEvent) => {
    event.preventDefault();
    const clean = codigo.trim().toUpperCase();
    if (!clean) return;
    aoAbrirSala?.();
    entrarNaSala(clean);
    setCodigo("");
  };

  const comecarArraste = (
    event: PointerEventDoReact<HTMLButtonElement>,
    codigo: string,
  ) => {
    if (event.button !== 0 || !podeEditar) return;
    // No focus or text selection mid-drag.
    event.preventDefault();
    arraste.current = { codigo, inicio: event.clientY, moveu: false };
    setArrastando(codigo);

    // The pointer is tracked in the window, not in the handle: when changing from group to
    // line is reassembled (another parent), and the old handle leaves the document in the middle
    // of the drag. With listeners at the window, the gesture continues until released.
    window.addEventListener("pointermove", aoMoverArraste);
    window.addEventListener("pointerup", aoSoltarArraste);
    window.addEventListener("pointercancel", aoSoltarArraste);
  };

  /**
   * The room or group under the pointer gives up its place: on top of another room it enters
   * before her; on the label or empty group notice, enters at the end. So a
   * empty group also accepts the drag (and shows where).
   */
  const aoMoverArraste = (event: PointerEvent) => {
    const atual = arraste.current;
    if (!atual) return;
    if (!atual.moveu && Math.abs(event.clientY - atual.inicio) < 4) return;
    atual.moveu = true;
    const alvos = document.querySelectorAll<HTMLElement>(
      ".room-item, .room-group-title, .room-group-vazio",
    );
    for (const alvo of alvos) {
      const caixa = alvo.getBoundingClientRect();
      if (event.clientY < caixa.top || event.clientY > caixa.bottom) continue;
      const destination =
        alvo.closest<HTMLElement>(".room-group")?.dataset.grupo;
      if (!destination) return;
      const antesDe = alvo.dataset.codigo;
      if (antesDe === atual.codigo) return;
      setLayout((atualLayout) =>
        atualLayout
          ? moveRoom(atualLayout, atual.codigo, destination, antesDe)
          : atualLayout,
      );
      return;
    }
  };

  /**
   * Letting go is the moment to send: during dragging the layout only changes on the screen.
   */
  const aoSoltarArraste = () => {
    window.removeEventListener("pointermove", aoMoverArraste);
    window.removeEventListener("pointerup", aoSoltarArraste);
    window.removeEventListener("pointercancel", aoSoltarArraste);
    const moveu = arraste.current?.moveu;
    arraste.current = null;
    setArrastando(null);
    if (moveu && layoutEmUso.current) saveGroups(layoutEmUso.current);
  };

  /**
   * Keyboard: ↑/↓ reorders in group; Ctrl+↑/↓ changes group.
   */
  const teclarArraste = (
    event: KeyboardEventDoReact<HTMLButtonElement>,
    codigo: string,
  ) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const passo: -1 | 1 = event.key === "ArrowUp" ? -1 : 1;
    const deGrupo = event.ctrlKey || event.metaKey;
    change((atual) =>
      deGrupo
        ? moveFromGroup(atual, codigo, passo)
        : moveInList(atual, codigo, passo),
    );
  };

  const arrasteDaSala: ArrasteDaSala = {
    comecar: comecarArraste,
    teclar: teclarArraste,
  };

  /**
   * Move entire group: The header handle drags the category (rooms
   * go together). Enter before the group with the middle below the pointer;
   * passing them all, it goes to the end.
   */
  const comecarArrasteDoGrupo = (
    event: PointerEventDoReact<HTMLButtonElement>,
    id: string,
  ) => {
    if (event.button !== 0 || !podeEditar) return;
    event.preventDefault();
    arrasteDoGrupo.current = { id, inicio: event.clientY, moveu: false };
    setMovendoGrupo(id);
    window.addEventListener("pointermove", aoMoverGrupo);
    window.addEventListener("pointerup", aoSoltarGrupo);
    window.addEventListener("pointercancel", aoSoltarGrupo);
  };

  const aoMoverGrupo = (event: PointerEvent) => {
    const atual = arrasteDoGrupo.current;
    if (!atual) return;
    if (!atual.moveu && Math.abs(event.clientY - atual.inicio) < 4) return;
    atual.moveu = true;

    let antesDe: string | null = null;
    const groups = document.querySelectorAll<HTMLElement>(
      ".room-group[data-grupo]",
    );
    for (const alvo of groups) {
      const id = alvo.dataset.grupo;
      // "No group" is the end of the list: it is not a reference.
      if (!id || id === NO_GROUP || id === atual.id) continue;
      const caixa = alvo.getBoundingClientRect();
      if (event.clientY < caixa.top + caixa.height / 2) {
        antesDe = id;
        break;
      }
    }
    setLayout((atualLayout) =>
      atualLayout ? moveGroup(atualLayout, atual.id, antesDe) : atualLayout,
    );
  };

  const aoSoltarGrupo = () => {
    window.removeEventListener("pointermove", aoMoverGrupo);
    window.removeEventListener("pointerup", aoSoltarGrupo);
    window.removeEventListener("pointercancel", aoSoltarGrupo);
    const moveu = arrasteDoGrupo.current?.moveu;
    arrasteDoGrupo.current = null;
    setMovendoGrupo(null);
    if (moveu && layoutEmUso.current) saveGroups(layoutEmUso.current);
  };

  /**
   * ↑/↓ on the group handle: move up or down one role, without dragging.
   */
  const teclarGrupo = (
    event: KeyboardEventDoReact<HTMLButtonElement>,
    id: string,
  ) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const passo: -1 | 1 = event.key === "ArrowUp" ? -1 : 1;
    change((atual) => moveGroupInList(atual, id, passo));
  };

  const novoGrupo = () => {
    if (!layout || !podeEditar) return;
    const next = createGroup(layout);
    const criado = next.grupos[next.grupos.length - 1];
    setLayout(next);
    saveGroups(next);
    if (!criado) return;
    setEditando(criado.id);
    setNomeEmEdicao(criado.nome);
  };

  const salvarNomeDoGrupo = (id: string) => {
    const name = nomeEmEdicao.trim();
    if (name) change((atual) => renameGroup(atual, id, name));
    setEditando(null);
  };

  const montarLinha = (item: RoomSummary, indice: number) => {
    const lendo = lendoDeFora && codigoLido === item.code;
    // Highlight: the call room, the open channel in the center or the one that is
    // being read on the side — even empty.
    const ativa =
      room?.code === item.code || salaDeTexto?.code === item.code || lendo;
    return (
      <LinhaDaSala
        key={item.code}
        item={item}
        indice={indice}
        ativa={ativa}
        lendo={lendo}
        arrastando={arrastando === item.code}
        recolhida={recolhidas.includes(item.code)}
        eu={meuId}
        podeArrastar={podeEditar}
        podeMoverMembros={podeMoverMembros}
        arraste={arrasteDaSala}
        aoGerenciar={aoGerenciarSala}
        aoRecolherParticipantes={alternarRecolhida}
        aoAbrirSala={aoAbrirSala}
      />
    );
  };

  /**
   * Group without rooms: a visible target for anyone who is going to drag one here.
   */
  const grupoVazio = (grupoId: string) => (
    <p className="room-group-vazio" data-testid={`grupo-vazio-${grupoId}`}>
      {podeEditar ? t("rooms.group.emptyCanDrag") : t("rooms.group.empty")}
    </p>
  );

  const tituloDoGrupo = (
    grupoId: string,
    nomeDoGrupo: string,
    recolhido: boolean,
  ) => (
    <h3 className="room-group-title">
      {/*
       * Group handle: drags the entire category, with the rooms inside.
       */}
      {podeEditar && grupoId !== NO_GROUP && editando !== grupoId && (
        <button
          type="button"
          className="room-grip room-grip--grupo"
          title={t("rooms.group.dragTitle")}
          aria-label={t("rooms.group.move", { nome: nomeDoGrupo })}
          data-testid={`mover-grupo-${grupoId}`}
          onPointerDown={(event) => comecarArrasteDoGrupo(event, grupoId)}
          onKeyDown={(event) => teclarGrupo(event, grupoId)}
        >
          ⠿
        </button>
      )}
      {editando === grupoId ? (
        <input
          className="room-group-input"
          value={nomeEmEdicao}
          maxLength={30}
          autoFocus
          aria-label={t("rooms.group.nameLabel")}
          data-testid={`nome-do-grupo-${grupoId}`}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setNomeEmEdicao(event.target.value)}
          onBlur={() => salvarNomeDoGrupo(grupoId)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              salvarNomeDoGrupo(grupoId);
            } else if (event.key === "Escape") {
              setEditando(null);
            }
          }}
        />
      ) : (
        <button
          type="button"
          className="room-group-toggle"
          aria-expanded={!recolhido}
          aria-label={
            recolhido
              ? t("rooms.group.open", { nome: nomeDoGrupo })
              : t("rooms.group.close", { nome: nomeDoGrupo })
          }
          data-testid={`grupo-${grupoId}`}
          onClick={() => alternarGrupo(grupoId)}
        >
          <span className="room-group-caret" aria-hidden="true">
            {recolhido ? "▸" : "▾"}
          </span>
          <span className="room-group-nome">{nomeDoGrupo}</span>
        </button>
      )}
      <span className="room-group-linha" aria-hidden="true" />
      {podeEditar && editando !== grupoId && grupoId !== NO_GROUP && (
        <span className="room-group-acoes">
          <button
            type="button"
            className="room-group-acao"
            title={t("rooms.group.permissionsTitle", { nome: nomeDoGrupo })}
            aria-label={t("rooms.group.permissions", { nome: nomeDoGrupo })}
            data-testid={`permissoes-do-grupo-${grupoId}`}
            onClick={() => aoGerenciarGrupo({ id: grupoId, nome: nomeDoGrupo })}
          >
            <IoSettingsOutline />
          </button>
          <button
            type="button"
            className="room-group-acao"
            title={t("rooms.group.rename", { nome: nomeDoGrupo })}
            aria-label={t("rooms.group.rename", { nome: nomeDoGrupo })}
            data-testid={`renomear-${grupoId}`}
            onClick={() => {
              setEditando(grupoId);
              setNomeEmEdicao(nomeDoGrupo);
            }}
          >
            ✎
          </button>
          <button
            type="button"
            className="room-group-acao"
            title={t("rooms.group.removeTitle", { nome: nomeDoGrupo })}
            aria-label={t("rooms.group.remove", { nome: nomeDoGrupo })}
            data-testid={`remover-${grupoId}`}
            onClick={() => change((atual) => removeGroup(atual, grupoId))}
          >
            ✕
          </button>
        </span>
      )}
    </h3>
  );

  return (
    <aside
      id="menu-lateral"
      className={`sidebar${abertaNoCelular ? " is-mobile-open" : ""}`}
      aria-label={t("rooms.sidebar.navigation")}
    >
      {aoFecharMenu && (
        <button
          type="button"
          className="sidebar-close-mobile"
          aria-label={t("app.closeMenu")}
          title={t("app.closeMenu")}
          data-testid="fechar-menu"
          onClick={aoFecharMenu}
        >
          ✕
        </button>
      )}
      <button
        type="button"
        className="brand-lockup"
        data-testid="ir-para-inicio"
        onClick={aoInicio}
      >
        <span className="brand-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span className="brand-copy">
          <span className="brand-title">
            <span className="brand-name">Vértice </span>
            <span className="brand-version">v{version}</span>
          </span>
          <span className="brand-caption">{t("rooms.brand.caption")}</span>
        </span>
      </button>

      {onOpenThemes && (
        <button
          type="button"
          className="sidebar-store"
          data-testid="open-themes"
          onClick={onOpenThemes}
        >
          {modo === "servidor" ? (
            <IoStorefrontOutline aria-hidden="true" />
          ) : (
            <IoColorPaletteOutline aria-hidden="true" />
          )}
          <span>
            {modo === "servidor"
              ? t("rooms.sidebar.store")
              : t("rooms.sidebar.themes")}
          </span>
        </button>
      )}

      <div className="sidebar-section-heading">
        <span>{t("rooms.sidebar.yourRooms")}</span>
        <button
          className="icon-button small"
          title={t("rooms.sidebar.createRoom")}
          aria-label={t("rooms.sidebar.createRoom")}
          data-testid="criar-sala"
          onClick={aoCriarSala}
        >
          +
        </button>
      </div>

      <form className="join-room-form" onSubmit={entrarPorCodigo}>
        <input
          maxLength={8}
          autoComplete="off"
          placeholder={t("rooms.sidebar.codePlaceholder")}
          aria-label={t("rooms.sidebar.codeLabel")}
          value={codigo}
          data-testid="entrada-codigo"
          onChange={(event) => setCodigo(event.target.value)}
        />
        <button
          type="submit"
          title={t("rooms.sidebar.joinByCode")}
          aria-label={t("rooms.sidebar.joinByCode")}
        >
          ↗
        </button>
      </form>

      <nav
        className={`room-list${arrastando ? " arrastando" : ""}`}
        aria-label={t("rooms.sidebar.available")}
        data-testid="lista-de-salas"
      >
        {rooms.length === 0 && (
          <p className="room-empty">{t("rooms.sidebar.empty")}</p>
        )}

        {montado.grupos.map(({ grupo, itens }) => {
          const fechado = Boolean(recolhidos[grupo.id]);
          return (
            <div
              className={`room-group${movendoGrupo === grupo.id ? " is-movendo" : ""}`}
              key={grupo.id}
              data-grupo={grupo.id}
            >
              {tituloDoGrupo(grupo.id, grupo.nome, fechado)}
              {!fechado &&
                itens.map((item, indice) => montarLinha(item, indice))}
              {!fechado && itens.length === 0 && grupoVazio(grupo.id)}
            </div>
          );
        })}

        {montado.soltas.length > 0 && (
          <div className="room-group" data-grupo={NO_GROUP}>
            {tituloDoGrupo(
              NO_GROUP,
              t("rooms.sidebar.ungrouped"),
              Boolean(recolhidos[NO_GROUP]),
            )}
            {!recolhidos[NO_GROUP] &&
              montado.soltas.map((item, indice) => montarLinha(item, indice))}
          </div>
        )}

        {podeEditar && !!rooms.length && (
          <button
            type="button"
            className="room-group-nova"
            title={t("rooms.sidebar.newGroupTitle")}
            data-testid="novo-grupo"
            onClick={novoGrupo}
          >
            {t("rooms.sidebar.newGroup")}
          </button>
        )}
      </nav>

      <div className="sidebar-footer">
        <div className="profile-row">
          <UserAvatar
            name={name || t("rooms.sidebar.guest")}
            avatar={perfil?.avatar}
            avatarMime={perfil?.avatarMime}
            colorIndex={1}
          />
          <div className="profile-details">
            <div className="profile-name-row">
              <strong data-testid="meu-nome">
                {name || t("rooms.sidebar.guest")}
              </strong>
              <EtiquetaDeCargo
                cargo={
                  perfil?.owner
                    ? { name: t("auth.account.owner"), color: "#f0c674" }
                    : (perfil?.roles?.[0] ?? null)
                }
                pequena
              />
            </div>
            <SeletorDeStatus />
          </div>
          {aoAbrirVpn && modo === "local" && getDesktopBridge() && (
            <button
              className="icon-button"
              title={t("rooms.sidebar.vpn")}
              aria-label={t("rooms.sidebar.vpn")}
              data-testid="abrir-vpn"
              onClick={aoAbrirVpn}
            >
              <IoShieldCheckmarkOutline />
            </button>
          )}
          <button
            className="icon-button"
            title={t("rooms.sidebar.nameAndServer")}
            aria-label={t("rooms.sidebar.nameAndServer")}
            data-testid="abrir-conta"
            onClick={aoAbrirConta}
          >
            <IoSettingsOutline />
          </button>
        </div>
      </div>
    </aside>
  );
}
