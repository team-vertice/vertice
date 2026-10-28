import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { EtiquetaDeCargo } from "@/features/cargos/EtiquetaDeCargo";
import { abrirSalaDeTexto, espiarChat } from "@/lib/chat/cliente";
import { pedirPermissaoDeNotificacao } from "@/lib/notificacoes/avisar";
import { entrarNaSala } from "@/lib/runtime";
import type { ParticipanteDaLista, SalaResumo } from "@/types/signaling";
import type {
  KeyboardEvent as KeyboardEventDoReact,
  PointerEvent as PointerEventDoReact,
} from "react";
import { IoSettingsOutline } from "react-icons/io5";

export interface ArrasteDaSala {
  comecar: (evento: PointerEventDoReact<HTMLButtonElement>, codigo: string) => void;
  teclar: (evento: KeyboardEventDoReact<HTMLButtonElement>, codigo: string) => void;
}

interface Props {
  item: SalaResumo;
  /**
 * role within the group: defines the color of the glyph.
 */
  indice: number;
  ativa: boolean;
  lendo: boolean;
  arrastando: boolean;
  recolhida: boolean;
  eu: string | null;
  /**
 * Only the Owner/Administrator drags it: for others, the handle doesn't even appear.
 */
  podeArrastar: boolean;
  arraste: ArrasteDaSala;
  aoGerenciar: (codigo: string) => void;
  aoRecolherParticipantes: (codigo: string) => void;
}

/**
 * The state in words: serves the screen reader and tests.
 */
const estadoDe = (pessoa: ParticipanteDaLista): string =>
  [
    pessoa.deafened ? "surdo" : pessoa.muted ? "mudo" : "",
    pessoa.screenSharing ? "transmitindo" : "",
  ]
    .filter(Boolean)
    .join(" ");

function Participante({
  codigo,
  pessoa,
  eu,
}: {
  codigo: string;
  pessoa: ParticipanteDaLista;
  eu: boolean;
}) {
  const { t } = useTranslation();
  // Only voice rooms have participants; text room is a channel and does not go here.
  const estado = estadoDe(pessoa);
  // `data-estado` is internal contract (the CSS reads "transmitting"); the title is
  // interface text and follows the language.
  const estadoFalado = [
    pessoa.deafened
      ? t("rooms.room.deafened")
      : pessoa.muted
        ? t("rooms.room.muted")
        : "",
    pessoa.screenSharing ? t("rooms.room.sharing") : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <li
      className="room-member"
      data-testid={`participante-${codigo}-${pessoa.id}`}
      data-estado={estado}
    >
      <span className="room-member-name">
        {pessoa.name}
        {eu && <small> {t("rooms.room.you")}</small>}
        <EtiquetaDeCargo cargo={pessoa.cargo} pequena />
      </span>
      <span
        className="room-member-state"
        title={estadoFalado || t("rooms.room.speaking")}
      >
        {pessoa.screenSharing && <Icone nome="tela" tamanho={12} />}
        {pessoa.deafened ? (
          <Icone nome="fone" tamanho={12} />
        ) : (
          pessoa.muted && <Icone nome="microfone" tamanho={12} />
        )}
      </span>
    </li>
  );
}

/**
 * A room in the list: drag handle, glyph, name, count (voice numbers), and the
 * actions that appear above the line when hovering the mouse. The highlight is the line
 * entire — including the handle and actions — and not just the name button.
 */
export function LinhaDaSala({
  item,
  indice,
  ativa,
  lendo,
  arrastando,
  recolhida,
  eu,
  podeArrastar,
  arraste,
  aoGerenciar,
  aoRecolherParticipantes,
}: Props) {
  const { t } = useTranslation();
  const texto = item.tipo === "texto";
  return (
    <div
      className={`room-item${arrastando ? " is-arrastando" : ""}`}
      data-codigo={item.code}
    >
      <div className={`room-row${ativa ? " active" : ""}${lendo ? " is-lendo" : ""}`}>
        {podeArrastar && (
          <button
            type="button"
            className="room-grip"
            title={t("rooms.room.dragTitle")}
            aria-label={t("rooms.room.reorder", { nome: item.name })}
            data-testid={`alca-${item.code}`}
            onPointerDown={(evento) => arraste.comecar(evento, item.code)}
            onKeyDown={(evento) => arraste.teclar(evento, item.code)}
          >
            ⠿
          </button>
        )}

        <button
          type="button"
          className="room-button"
          title={item.description}
          data-testid={`sala-${item.code}`}
          onClick={() => {
            // Click is the gesture that the browser accepts to ask for warning permission.
            void pedirPermissaoDeNotificacao();
            // Text room is a channel: opens in the center and maintains the call.
            if (texto) abrirSalaDeTexto(item.code);
            else entrarNaSala(item.code);
          }}
        >
          <span
            className={`room-glyph${texto ? " is-texto" : ""}`}
            data-cor={indice % 3}
            aria-hidden="true"
          >
            {texto ? "#" : item.icon}
          </span>
          <span className="room-name">
            {item.name}
            {item.protegida && (
              <i
                className="room-lock"
                title={t("rooms.room.passwordTitle")}
                aria-label={t("rooms.room.passwordAria")}
                data-testid={`cadeado-${item.code}`}
              >
                🔒
              </i>
            )}
          </span>
          {!texto && (
            <span className={`room-count${item.count > 0 ? " is-cheia" : ""}`}>
              {item.count}
            </span>
          )}
        </button>

        <div className="room-actions">
          {/*
 * Permissions: only for those who manage it (Owner, Administrator,
 *               `gerenciar_salas` or creator).
 */}
          {item.gerenciar && (
            <button
              type="button"
              className="room-chat"
              title={t("rooms.room.permissions", { nome: item.name })}
              aria-label={t("rooms.room.permissions", { nome: item.name })}
              data-testid={`permissoes-da-sala-${item.code}`}
              onClick={() => aoGerenciar(item.code)}
            >
              <IoSettingsOutline />
            </button>
          )}

          {/*
 * Read the chat without logging in: only in voice rooms without a password.
 */}
          {!item.protegida && !texto && (
            <button
              type="button"
              className={`room-chat${lendo ? " is-lendo" : ""}`}
              title={
                lendo
                  ? t("rooms.room.chatOpenTitle", { nome: item.name })
                  : t("rooms.room.readChatTitle", { nome: item.name })
              }
              aria-label={t("rooms.room.readChatTitle", { nome: item.name })}
              data-testid={`chat-da-sala-${item.code}`}
              onClick={() => espiarChat(item.code)}
            >
              <Icone nome="chat" tamanho={15} />
            </button>
          )}

          {!!item.participantes?.length && (
            <button
              type="button"
              className="room-members-toggle"
              aria-expanded={!recolhida}
              aria-label={
                recolhida
                  ? t("rooms.room.showParticipants", { nome: item.name })
                  : t("rooms.room.hideParticipants", { nome: item.name })
              }
              title={
                recolhida
                  ? t("rooms.room.showParticipantsTitle")
                  : t("rooms.room.hideParticipantsTitle")
              }
              data-testid={`recolher-participantes-${item.code}`}
              onClick={() => aoRecolherParticipantes(item.code)}
            >
              {recolhida ? "▸" : "▾"}
            </button>
          )}
        </div>
      </div>

      {!!item.participantes?.length && !recolhida && (
        <ul className="room-members" data-testid={`participantes-${item.code}`}>
          {item.participantes.map((pessoa) => (
            <Participante
              key={pessoa.id}
              codigo={item.code}
              pessoa={pessoa}
              eu={pessoa.id === eu}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

