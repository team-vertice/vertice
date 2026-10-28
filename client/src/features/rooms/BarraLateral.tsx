import "./BarraLateral.css";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as KeyboardEventDoReact,
  type PointerEvent as PointerEventDoReact,
} from "react";
import { useTranslation } from "react-i18next";
import { ARMAZENAMENTO } from "@/config";
import { MedidorDePing } from "@/features/call/MedidorDePing";
import { EtiquetaDeCargo } from "@/features/cargos/EtiquetaDeCargo";
import { iniciais } from "@/lib/formato";
import { entrarNaSala } from "@/lib/runtime";
import type { SalaResumo } from "@/types/signaling";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import {
  SEM_GRUPO,
  agrupar,
  criarGrupo,
  encaixarNovas,
  layoutPadrao,
  lerLayout,
  moverDeGrupo,
  moverGrupo,
  moverGrupoNaLista,
  moverNaLista,
  moverSala,
  removerGrupo,
  renomearGrupo,
  type LayoutDasSalas,
} from "@/lib/salas/layout";
import { salvarGrupos } from "@/lib/salas/grupos";
import { useGrupos } from "@/stores/grupos";
import { LinhaDaSala, type ArrasteDaSala } from "./LinhaDaSala";
import { version } from "../../../../package.json";
import { IoSettingsOutline } from "react-icons/io5";

interface Props {
  aoAbrirConta: () => void;
  aoCriarSala: () => void;
  aoGerenciarSala: (codigo: string) => void;
  /**
 * Group permissions — those that its rooms can inherit.
 */
  aoGerenciarGrupo: (grupo: { id: string; nome: string }) => void;
}

/**
 * Collected groups: this is the preference of the viewer, not the server.
 */
function lerGruposRecolhidos(): Record<string, boolean> {
  try {
    const lidos = JSON.parse(
      localStorage.getItem(ARMAZENAMENTO.gruposRecolhidos) ?? "{}",
    ) as Record<string, unknown> | null;
    if (!lidos || typeof lidos !== "object" || Array.isArray(lidos)) return {};
    const recolhidos: Record<string, boolean> = {};
    for (const [chave, valor] of Object.entries(lidos))
      if (valor === true) recolhidos[chave] = true;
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
      localStorage.getItem(ARMAZENAMENTO.participantesRecolhidos) ?? "[]",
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
  aoCriarSala,
  aoGerenciarSala,
  aoGerenciarGrupo,
}: Props) {
  const { t } = useTranslation();
  const { salas, sala, salaDeTexto, nome, meuId, perfil, modo, conta } = useChamada();
  const lendoDeFora = useChat((estado) => estado.deFora);
  const codigoLido = useChat((estado) => estado.sala);
  const { layout: layoutDoServidor, podeEditar: podeEditarNoServidor, recebido } = useGrupos();
  const [codigo, setCodigo] = useState("");
  const [recolhidas, setRecolhidas] = useState<string[]>(lerRecolhidas);
  const [recolhidos, setRecolhidos] = useState<Record<string, boolean>>(lerGruposRecolhidos);
  // While the server did not respond, the local cache (and the right that the
  // profile already counts); Afterwards, the server is in charge.
  const [layout, setLayout] = useState<LayoutDasSalas | null>(() =>
    layoutDoServidor ?? lerLayout(),
  );
  const [arrastando, setArrastando] = useState<string | null>(null);
  // Group being dragged (entire header moves, not rooms).
  const [movendoGrupo, setMovendoGrupo] = useState<string | null>(null);
  const arrasteDoGrupo = useRef<{ id: string; inicio: number; moveu: boolean } | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [nomeEmEdicao, setNomeEmEdicao] = useState("");
  const arraste = useRef<{ codigo: string; inicio: number; moveu: boolean } | null>(null);
  // Dragging changes the layout several times; the server only receives it at the end.
  const layoutEmUso = useRef<LayoutDasSalas | null>(null);

  // Before the server's response: in local mode, the account created in the app applies
  // (guest does not organize); in server mode, Owner/Administrator.
  const podeEditar = recebido
    ? podeEditarNoServidor
    : modo === "local"
      ? conta
      : Boolean(perfil?.dono || perfil?.permissoes?.includes("administrador"));

  // New server layout (login, someone else editing) replaces location.
  useEffect(() => {
    if (layoutDoServidor) setLayout(layoutDoServidor);
  }, [layoutDoServidor]);

  // First opening with rooms: two groups (voice and text) as a starting point.
  useEffect(() => {
    if (layout || !salas.length) return;
    setLayout(layoutPadrao(salas));
  }, [layout, salas]);

  // The server without groups (first time, or the guest who became an account now
  // can organize): whoever organizes sends what is already on the screen. Without this the
  // server is left without any layout — and the group, which holds the permissions
  // inheritable, would not exist there.
  useEffect(() => {
    if (!recebido || layoutDoServidor || !layout || !podeEditar) return;
    salvarGrupos(layout);
  }, [recebido, layoutDoServidor, layout, podeEditar]);

  useEffect(() => {
    layoutEmUso.current = layout;
  }, [layout]);

  // Room that appeared later — created or released by permission — is left without a group.
  // Only those who edit record this: for others, the screen already shows "No group".
  useEffect(() => {
    if (!layout || !podeEditar) return;
    const encaixado = encaixarNovas(layout, salas);
    if (encaixado === layout) return;
    setLayout(encaixado);
    salvarGrupos(encaixado);
  }, [layout, salas, podeEditar]);

  const montado = agrupar(layout ?? { grupos: [], soltas: [] }, salas);

  /**
 * Change made by the editor: it is valid on the screen and goes to the server.
 */
  const alterar = (mudanca: (atual: LayoutDasSalas) => LayoutDasSalas) => {
    if (!podeEditar) return;
    const proximo = layout ? mudanca(layout) : layout;
    if (!proximo || proximo === layout) return;
    setLayout(proximo);
    salvarGrupos(proximo);
  };

  const alternarGrupo = (id: string) =>
    setRecolhidos((atual) => {
      const proximo = { ...atual, [id]: !atual[id] };
      try {
        localStorage.setItem(ARMAZENAMENTO.gruposRecolhidos, JSON.stringify(proximo));
      } catch {
        /*
 * private mode: valid only in this session
 */
      }
      return proximo;
    });

  const alternarRecolhida = (sala: string) => {
    const proximas = recolhidas.includes(sala)
      ? recolhidas.filter((c) => c !== sala)
      : [...recolhidas, sala];
    setRecolhidas(proximas);
    try {
      localStorage.setItem(
        ARMAZENAMENTO.participantesRecolhidos,
        JSON.stringify(proximas),
      );
    } catch {
      /*
 * private mode: valid only in this session
 */
    }
  };

  const entrarPorCodigo = (evento: FormEvent) => {
    evento.preventDefault();
    const limpo = codigo.trim().toUpperCase();
    if (!limpo) return;
    entrarNaSala(limpo);
    setCodigo("");
  };

  const comecarArraste = (
    evento: PointerEventDoReact<HTMLButtonElement>,
    codigo: string,
  ) => {
    if (evento.button !== 0 || !podeEditar) return;
    // No focus or text selection mid-drag.
    evento.preventDefault();
    arraste.current = { codigo, inicio: evento.clientY, moveu: false };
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
  const aoMoverArraste = (evento: PointerEvent) => {
    const atual = arraste.current;
    if (!atual) return;
    if (!atual.moveu && Math.abs(evento.clientY - atual.inicio) < 4) return;
    atual.moveu = true;
    const alvos = document.querySelectorAll<HTMLElement>(
      ".room-item, .room-group-title, .room-group-vazio",
    );
    for (const alvo of alvos) {
      const caixa = alvo.getBoundingClientRect();
      if (evento.clientY < caixa.top || evento.clientY > caixa.bottom) continue;
      const destino = alvo.closest<HTMLElement>(".room-group")?.dataset.grupo;
      if (!destino) return;
      const antesDe = alvo.dataset.codigo;
      if (antesDe === atual.codigo) return;
      setLayout((atualLayout) =>
        atualLayout ? moverSala(atualLayout, atual.codigo, destino, antesDe) : atualLayout,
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
    if (moveu && layoutEmUso.current) salvarGrupos(layoutEmUso.current);
  };

  /**
 * Keyboard: ↑/↓ reorders in group; Ctrl+↑/↓ changes group.
 */
  const teclarArraste = (
    evento: KeyboardEventDoReact<HTMLButtonElement>,
    codigo: string,
  ) => {
    if (evento.key !== "ArrowUp" && evento.key !== "ArrowDown") return;
    evento.preventDefault();
    const passo: -1 | 1 = evento.key === "ArrowUp" ? -1 : 1;
    const deGrupo = evento.ctrlKey || evento.metaKey;
    alterar((atual) =>
      deGrupo ? moverDeGrupo(atual, codigo, passo) : moverNaLista(atual, codigo, passo),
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
    evento: PointerEventDoReact<HTMLButtonElement>,
    id: string,
  ) => {
    if (evento.button !== 0 || !podeEditar) return;
    evento.preventDefault();
    arrasteDoGrupo.current = { id, inicio: evento.clientY, moveu: false };
    setMovendoGrupo(id);
    window.addEventListener("pointermove", aoMoverGrupo);
    window.addEventListener("pointerup", aoSoltarGrupo);
    window.addEventListener("pointercancel", aoSoltarGrupo);
  };

  const aoMoverGrupo = (evento: PointerEvent) => {
    const atual = arrasteDoGrupo.current;
    if (!atual) return;
    if (!atual.moveu && Math.abs(evento.clientY - atual.inicio) < 4) return;
    atual.moveu = true;

    let antesDe: string | null = null;
    const grupos = document.querySelectorAll<HTMLElement>(".room-group[data-grupo]");
    for (const alvo of grupos) {
      const id = alvo.dataset.grupo;
      // "No group" is the end of the list: it is not a reference.
      if (!id || id === SEM_GRUPO || id === atual.id) continue;
      const caixa = alvo.getBoundingClientRect();
      if (evento.clientY < caixa.top + caixa.height / 2) {
        antesDe = id;
        break;
      }
    }
    setLayout((atualLayout) =>
      atualLayout ? moverGrupo(atualLayout, atual.id, antesDe) : atualLayout,
    );
  };

  const aoSoltarGrupo = () => {
    window.removeEventListener("pointermove", aoMoverGrupo);
    window.removeEventListener("pointerup", aoSoltarGrupo);
    window.removeEventListener("pointercancel", aoSoltarGrupo);
    const moveu = arrasteDoGrupo.current?.moveu;
    arrasteDoGrupo.current = null;
    setMovendoGrupo(null);
    if (moveu && layoutEmUso.current) salvarGrupos(layoutEmUso.current);
  };

  /**
 * ↑/↓ on the group handle: move up or down one role, without dragging.
 */
  const teclarGrupo = (evento: KeyboardEventDoReact<HTMLButtonElement>, id: string) => {
    if (evento.key !== "ArrowUp" && evento.key !== "ArrowDown") return;
    evento.preventDefault();
    const passo: -1 | 1 = evento.key === "ArrowUp" ? -1 : 1;
    alterar((atual) => moverGrupoNaLista(atual, id, passo));
  };

  const novoGrupo = () => {
    if (!layout || !podeEditar) return;
    const proximo = criarGrupo(layout);
    const criado = proximo.grupos[proximo.grupos.length - 1];
    setLayout(proximo);
    salvarGrupos(proximo);
    if (!criado) return;
    setEditando(criado.id);
    setNomeEmEdicao(criado.nome);
  };

  const salvarNomeDoGrupo = (id: string) => {
    const nome = nomeEmEdicao.trim();
    if (nome) alterar((atual) => renomearGrupo(atual, id, nome));
    setEditando(null);
  };

  const montarLinha = (item: SalaResumo, indice: number) => {
    const lendo = lendoDeFora && codigoLido === item.code;
    // Highlight: the call room, the open channel in the center or the one that is
    // being read on the side — even empty.
    const ativa =
      sala?.code === item.code || salaDeTexto?.code === item.code || lendo;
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
        arraste={arrasteDaSala}
        aoGerenciar={aoGerenciarSala}
        aoRecolherParticipantes={alternarRecolhida}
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

  const tituloDoGrupo = (grupoId: string, nomeDoGrupo: string, recolhido: boolean) => (
    <h3 className="room-group-title">
      {/*
 * Group handle: drags the entire category, with the rooms inside.
 */}
      {podeEditar && grupoId !== SEM_GRUPO && editando !== grupoId && (
        <button
          type="button"
          className="room-grip room-grip--grupo"
          title={t("rooms.group.dragTitle")}
          aria-label={t("rooms.group.move", { nome: nomeDoGrupo })}
          data-testid={`mover-grupo-${grupoId}`}
          onPointerDown={(evento) => comecarArrasteDoGrupo(evento, grupoId)}
          onKeyDown={(evento) => teclarGrupo(evento, grupoId)}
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
          onFocus={(evento) => evento.currentTarget.select()}
          onChange={(evento) => setNomeEmEdicao(evento.target.value)}
          onBlur={() => salvarNomeDoGrupo(grupoId)}
          onKeyDown={(evento) => {
            if (evento.key === "Enter") {
              evento.preventDefault();
              salvarNomeDoGrupo(grupoId);
            } else if (evento.key === "Escape") {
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
      {podeEditar && editando !== grupoId && grupoId !== SEM_GRUPO && (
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
            onClick={() => alterar((atual) => removerGrupo(atual, grupoId))}
          >
            ✕
          </button>
        </span>
      )}
    </h3>
  );

  return (
    <aside className="sidebar" aria-label={t("rooms.sidebar.navigation")}>
      <div className="brand-lockup">
        <div className="brand-mark" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div>
          <div className="brand-title">
            <span className="brand-name">Vértice </span>
            <span className="brand-version">v{version}</span>
          </div>
          <span className="brand-caption">{t("rooms.brand.caption")}</span>
        </div>
      </div>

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
          onChange={(evento) => setCodigo(evento.target.value)}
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
        {salas.length === 0 && (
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
              {!fechado && itens.map((item, indice) => montarLinha(item, indice))}
              {!fechado && itens.length === 0 && grupoVazio(grupo.id)}
            </div>
          );
        })}

        {montado.soltas.length > 0 && (
          <div className="room-group" data-grupo={SEM_GRUPO}>
            {tituloDoGrupo(
              SEM_GRUPO,
              t("rooms.sidebar.ungrouped"),
              Boolean(recolhidos[SEM_GRUPO]),
            )}
            {!recolhidos[SEM_GRUPO] &&
              montado.soltas.map((item, indice) => montarLinha(item, indice))}
          </div>
        )}

        {podeEditar && !!salas.length && (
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
          <div className="avatar avatar-coral">
            {iniciais(nome || t("rooms.sidebar.guest"))}
          </div>
          <div className="profile-details">
            <strong data-testid="meu-nome">
              {nome || t("rooms.sidebar.guest")}
            </strong>
            <EtiquetaDeCargo
              cargo={
                perfil?.dono
                  ? { nome: t("auth.account.owner"), cor: "#f0c674" }
                  : (perfil?.cargos?.[0] ?? null)
              }
              pequena
            />
            <span>
              <i className="status-dot" /> {t("rooms.sidebar.online")}
            </span>
          </div>
          {/*
 * Outside the name block on purpose: in the narrow range of the phone
 *               lying down, that block disappears, and the meter needs to survive.
 */}
          <MedidorDePing />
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

