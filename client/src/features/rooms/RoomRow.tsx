import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { UserAvatar } from "@/components/UserAvatar";
import { SELF, useSpeaking } from "@/hooks/useSpeaking";
import { EtiquetaDeCargo } from "@/features/roles/RoleBadge";
import { openTextRoom, peekChat } from "@/lib/chat/client";
import { pedirPermissaoDeNotificacao } from "@/lib/notifications/notify";
import { entrarNaSala } from "@/lib/runtime";
import type { ListParticipant, RoomSummary } from "@/types/signaling-internal";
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
  item: RoomSummary;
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
  /** Leaving the welcome screen when a room/channel is chosen. */
  aoAbrirSala?: () => void;
}

/**
 * The state in words: serves the screen reader and tests.
 */
const estadoDe = (person: ListParticipant): string =>
  [
    person.deafened ? "surdo" : person.muted ? "mudo" : "",
    person.screenSharing ? "transmitindo" : "",
  ]
    .filter(Boolean)
    .join(" ");

function Participant({
  codigo,
  pessoa: person,
  eu,
  indice,
  speaking,
}: {
  codigo: string;
  pessoa: ListParticipant;
  eu: boolean;
  indice: number;
  speaking: ReadonlySet<string>;
}) {
  const { t } = useTranslation();
  const falando = speaking.has(eu ? SELF : person.id);
  // Only voice rooms have participants; text room is a channel and does not go here.
  const state = estadoDe(person);
  // `data-estado` is internal contract (the CSS reads "transmitting"); the title is
  // interface text and follows the language.
  const estadoFalado = [
    person.deafened
      ? t("rooms.room.deafened")
      : person.muted
        ? t("rooms.room.muted")
        : "",
    person.screenSharing ? t("rooms.room.sharing") : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <li
      className="room-member"
      data-testid={`participante-${codigo}-${person.id}`}
      data-estado={state}
    >
      <UserAvatar
        name={person.name}
        avatar={person.avatar}
        avatarMime={person.avatarMime}
        speaking={falando}
        colorIndex={indice}
      />
      <span className="room-member-name">
        {person.name}
        {eu && <small> {t("rooms.room.you")}</small>}
        <EtiquetaDeCargo cargo={person.cargo} pequena />
      </span>
      <span
        className="room-member-state"
        title={estadoFalado || t("rooms.room.speaking")}
      >
        {person.screenSharing && <Icone nome="tela" tamanho={12} />}
        {person.deafened ? (
          <Icone nome="fone" tamanho={12} />
        ) : (
          person.muted && <Icone nome="microfone" tamanho={12} />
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
  aoAbrirSala,
}: Props) {
  const { t } = useTranslation();
  const speaking = useSpeaking();
  const text = item.tipo === "texto";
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
            onPointerDown={(event) => arraste.comecar(event, item.code)}
            onKeyDown={(event) => arraste.teclar(event, item.code)}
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
            aoAbrirSala?.();
            // Text room is a channel: opens in the center and maintains the call.
            if (text) openTextRoom(item.code);
            else entrarNaSala(item.code);
          }}
        >
          <span
            className={`room-glyph${text ? " is-texto" : ""}`}
            data-cor={indice % 3}
            aria-hidden="true"
          >
            {text ? "#" : item.icon}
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
          {!text && (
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
          {!item.protegida && !text && (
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
              onClick={() => peekChat(item.code)}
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
          {item.participantes.map((person, indice) => (
            <Participant
              key={person.id}
              codigo={item.code}
              pessoa={person}
              indice={indice}
              speaking={speaking}
              eu={person.id === eu}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

