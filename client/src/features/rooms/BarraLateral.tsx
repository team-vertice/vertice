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
  /** Permissões do grupo — as que as salas dele podem herdar. */
  aoGerenciarGrupo: (grupo: { id: string; nome: string }) => void;
}

/** Grupos recolhidos: é preferência de quem olha, não do servidor. */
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

/** Salas cuja lista de participantes foi recolhida; guardado para sobreviver a recarregar. */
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
  // Enquanto o servidor não respondeu, vale o cache local (e o direito que o
  // perfil já conta); depois quem manda é o servidor.
  const [layout, setLayout] = useState<LayoutDasSalas | null>(() =>
    layoutDoServidor ?? lerLayout(),
  );
  const [arrastando, setArrastando] = useState<string | null>(null);
  // Grupo sendo arrastado (o cabeçalho inteiro muda de lugar, não as salas).
  const [movendoGrupo, setMovendoGrupo] = useState<string | null>(null);
  const arrasteDoGrupo = useRef<{ id: string; inicio: number; moveu: boolean } | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [nomeEmEdicao, setNomeEmEdicao] = useState("");
  const arraste = useRef<{ codigo: string; inicio: number; moveu: boolean } | null>(null);
  // O arraste mexe no layout várias vezes; o servidor só recebe no fim.
  const layoutEmUso = useRef<LayoutDasSalas | null>(null);

  // Antes da resposta do servidor: no modo local vale a conta criada no app
  // (visitante não organiza); no modo servidor, Dono/Administrador.
  const podeEditar = recebido
    ? podeEditarNoServidor
    : modo === "local"
      ? conta
      : Boolean(perfil?.dono || perfil?.permissoes?.includes("administrador"));

  // Layout novo do servidor (login, outra pessoa editando) substitui o local.
  useEffect(() => {
    if (layoutDoServidor) setLayout(layoutDoServidor);
  }, [layoutDoServidor]);

  // Primeira abertura com salas: dois grupos (voz e texto) como ponto de partida.
  useEffect(() => {
    if (layout || !salas.length) return;
    setLayout(layoutPadrao(salas));
  }, [layout, salas]);

  // O servidor sem grupos (primeira vez, ou o visitante que virou conta agora
  // pode organizar): quem organiza manda o que já está na tela. Sem isso o
  // servidor fica sem layout nenhum — e o grupo, que guarda as permissões
  // herdáveis, não existiria lá.
  useEffect(() => {
    if (!recebido || layoutDoServidor || !layout || !podeEditar) return;
    salvarGrupos(layout);
  }, [recebido, layoutDoServidor, layout, podeEditar]);

  useEffect(() => {
    layoutEmUso.current = layout;
  }, [layout]);

  // Sala que apareceu depois — criada ou liberada por permissão — fica sem grupo.
  // Só quem edita grava isso: para os outros, a tela já mostra em "Sem grupo".
  useEffect(() => {
    if (!layout || !podeEditar) return;
    const encaixado = encaixarNovas(layout, salas);
    if (encaixado === layout) return;
    setLayout(encaixado);
    salvarGrupos(encaixado);
  }, [layout, salas, podeEditar]);

  const montado = agrupar(layout ?? { grupos: [], soltas: [] }, salas);

  /** Mudança feita por quem edita: vale na tela e vai para o servidor. */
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
        /* modo privado: vale só nesta sessão */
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
      /* modo privado: vale só nesta sessão */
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
    // Sem foco nem seleção de texto no meio do arraste.
    evento.preventDefault();
    arraste.current = { codigo, inicio: evento.clientY, moveu: false };
    setArrastando(codigo);

    // O ponteiro é acompanhado na janela, e não na alça: ao mudar de grupo a
    // linha é remontada (outro pai), e a alça antiga sai do documento no meio
    // do arraste. Com os ouvintes na janela, o gesto continua até soltar.
    window.addEventListener("pointermove", aoMoverArraste);
    window.addEventListener("pointerup", aoSoltarArraste);
    window.addEventListener("pointercancel", aoSoltarArraste);
  };

  /**
   * A sala ou o grupo sob o ponteiro cede o lugar: em cima de outra sala entra
   * antes dela; no rótulo ou no aviso de grupo vazio, entra no fim. Assim um
   * grupo vazio também aceita o arraste (e mostra onde).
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

  /** Soltar é o momento de mandar: durante o arraste o layout só muda na tela. */
  const aoSoltarArraste = () => {
    window.removeEventListener("pointermove", aoMoverArraste);
    window.removeEventListener("pointerup", aoSoltarArraste);
    window.removeEventListener("pointercancel", aoSoltarArraste);
    const moveu = arraste.current?.moveu;
    arraste.current = null;
    setArrastando(null);
    if (moveu && layoutEmUso.current) salvarGrupos(layoutEmUso.current);
  };

  /** Teclado: ↑/↓ reordena no grupo; Ctrl+↑/↓ muda de grupo. */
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
   * Mover o grupo inteiro: a alça do cabeçalho arrasta a categoria (as salas
   * vão junto). Entra antes do grupo que estiver com o meio abaixo do ponteiro;
   * passando de todos, vai para o fim.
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
      // "Sem grupo" é o fim da lista: não serve de referência.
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

  /** ↑/↓ na alça do grupo: sobe ou desce uma posição, sem arrastar. */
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
    // Em evidência: a sala da chamada, o canal aberto no centro ou a que está
    // sendo lida na lateral — mesmo vazia.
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

  /** Grupo sem salas: um alvo visível para quem vai arrastar uma para cá. */
  const grupoVazio = (grupoId: string) => (
    <p className="room-group-vazio" data-testid={`grupo-vazio-${grupoId}`}>
      {podeEditar ? t("rooms.group.emptyCanDrag") : t("rooms.group.empty")}
    </p>
  );

  const tituloDoGrupo = (grupoId: string, nomeDoGrupo: string, recolhido: boolean) => (
    <h3 className="room-group-title">
      {/* Alça do grupo: arrasta a categoria inteira, com as salas dentro. */}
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
          {/* Fora do bloco do nome de propósito: na faixa estreita do telefone
              deitado aquele bloco some, e o medidor precisa sobreviver. */}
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

