import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { StatusIcons } from "@/components/Icons/status";
import { UserAvatar } from "@/components/UserAvatar";
import { SELF, useSpeaking } from "@/hooks/useSpeaking";
import { openTextRoom, peekChat } from "@/lib/chat/client";
import { pedirPermissaoDeNotificacao } from "@/lib/notifications/notify";
import { entrarNaSala, moverMembro } from "@/lib/runtime";
import type { ListParticipant, RoomSummary } from "@/types/signaling-internal";
import type {
  KeyboardEvent as KeyboardEventDoReact,
  PointerEvent as PointerEventDoReact,
} from "react";
import { IoSettingsOutline } from "react-icons/io5";
import { VpnBadge } from "@/features/vpn/VpnBadge";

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
  podeMoverMembros?: boolean;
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
    person.camera ? "camera" : "",
  ]
    .filter(Boolean)
    .join(" ");

function Participant({
  codigo,
  pessoa: person,
  eu,
  indice,
  speaking,
  podeMover,
}: {
  codigo: string;
  pessoa: ListParticipant;
  eu: boolean;
  indice: number;
  speaking: ReadonlySet<string>;
  podeMover: boolean;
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
    person.camera ? t("rooms.room.camera") : "",
  ]
    .filter(Boolean)
    .join(" ");
  // Pointer-based drag: works with mouse and touch (Android), unlike HTML5 DnD.
  // Moving yourself is always allowed; moving someone else depends on `podeMover`.
  const arrastavel = podeMover || eu;
  const limpando = useRef<(() => void) | null>(null);
  return (
    <li
      className="room-member"
      data-testid={`participante-${codigo}-${person.id}`}
      data-estado={state}
      data-moderacao=""
      data-alvo-id={person.id}
      data-alvo-conta={person.contaId ?? ""}
      data-alvo-nome={person.name}
      data-alvo-tag={person.usuario ?? person.name}
      data-alvo-online="1"
      data-alvo-bot={person.bot ? "1" : undefined}
      data-alvo-eu={eu ? "1" : undefined}
      data-alvo-servidor-mudo={person.serverMuted ? "1" : "0"}
      data-alvo-servidor-surdo={person.serverDeafened ? "1" : "0"}
      data-perfil-usuario={person.usuario ?? person.name}
      data-perfil-nome={person.name}
      data-perfil-conta={person.contaId ?? ""}
      data-perfil-avatar={person.avatar ?? ""}
      data-perfil-avatar-mime={person.avatarMime ?? ""}
      data-perfil-dono={person.cargo?.dono ? "1" : "0"}
      data-perfil-bot={person.bot ? "1" : undefined}
      data-perfil-cargo={JSON.stringify(person.cargo ?? null)}
      data-perfil-cargos={JSON.stringify(person.cargos ?? [])}
      data-mover={arrastavel ? "1" : undefined}
      title={arrastavel ? t("rooms.room.dragMember") : undefined}
      onPointerDown={(event) => {
        if (!arrastavel || event.button !== 0) return;
        const inicioX = event.clientX;
        const inicioY = event.clientY;
        let ativo = false;
        let alvo: HTMLElement | null = null;
        let fantasma: HTMLElement | null = null;

        const limpar = () => {
          window.removeEventListener("pointermove", mover);
          window.removeEventListener("pointerup", soltar);
          window.removeEventListener("pointercancel", soltar);
          alvo?.classList.remove("is-drop-member");
          fantasma?.remove();
          document.body.classList.remove("mover-membro-ativo");
          limpando.current = null;
        };
        const mover = (movimento: PointerEvent) => {
          if (!ativo) {
            if (Math.hypot(movimento.clientX - inicioX, movimento.clientY - inicioY) < 8)
              return;
            ativo = true;
            document.body.classList.add("mover-membro-ativo");
            fantasma = document.createElement("div");
            fantasma.className = "arraste-fantasma";
            fantasma.textContent = person.name;
            document.body.append(fantasma);
          }
          movimento.preventDefault();
          if (fantasma) {
            fantasma.style.left = `${movimento.clientX + 12}px`;
            fantasma.style.top = `${movimento.clientY + 12}px`;
          }
          const encontrado = document
            .elementFromPoint(movimento.clientX, movimento.clientY)
            ?.closest<HTMLElement>("[data-codigo]");
          const destino =
            encontrado && encontrado.dataset.tipo !== "texto" ? encontrado : null;
          if (alvo !== destino) alvo?.classList.remove("is-drop-member");
          alvo = destino;
          if (alvo) alvo.classList.add("is-drop-member");
        };
        const soltar = () => {
          const destino = alvo?.getAttribute("data-codigo") ?? null;
          const moveu = ativo;
          limpar();
          if (!moveu) return;
          // The browser may synthesize a click after the drag: the profile card ignores
          // clicks for a moment so the drop does not open it.
          document.documentElement.dataset.ignorarPerfil = String(Date.now());
          if (destino && destino !== codigo) moverMembro(person.id, destino);
        };
        limpando.current?.();
        limpando.current = limpar;
        window.addEventListener("pointermove", mover, { passive: false });
        window.addEventListener("pointerup", soltar, { once: true });
        window.addEventListener("pointercancel", soltar, { once: true });
      }}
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
      </span>
      {person.vpn && <VpnBadge ip={person.vpnIp} />}
      <span
        className="room-member-state"
        title={estadoFalado || t("rooms.room.speaking")}
      >
        <StatusIcons
          muted={person.muted}
          deafened={person.deafened}
          sharing={person.screenSharing}
          camera={person.camera}
        />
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
  podeMoverMembros = false,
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
      data-tipo={item.tipo ?? "voz"}
      onDragOver={(event) => {
        if (!podeMoverMembros || item.tipo === "texto") return;
        if (
          !event.dataTransfer.types.includes(
            "application/x-vertice-participante",
          )
        )
          return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        event.currentTarget.classList.add("is-drop-member");
      }}
      onDragLeave={(event) => {
        event.currentTarget.classList.remove("is-drop-member");
      }}
      onDrop={(event) => {
        if (!podeMoverMembros || item.tipo === "texto") return;
        const peerId = event.dataTransfer.getData(
          "application/x-vertice-participante",
        );
        event.currentTarget.classList.remove("is-drop-member");
        if (!peerId) return;
        event.preventDefault();
        event.stopPropagation();
        moverMembro(peerId, item.code);
      }}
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
          {!text && item.vpn?.ativo && (
            <span
              className="room-vpn"
              data-testid={`vpn-${item.code}`}
              title={t("rooms.room.vpnTitle", {
                conectados: item.vpn.conectados ?? 0,
                capacidade: item.vpn.capacidade,
              })}
            >
              VPN {item.vpn.conectados ?? 0}/{item.vpn.capacidade}
            </span>
          )}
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
              podeMover={podeMoverMembros}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

