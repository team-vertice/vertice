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
  /** Posição dentro do grupo: define a cor do glifo. */
  indice: number;
  ativa: boolean;
  lendo: boolean;
  arrastando: boolean;
  recolhida: boolean;
  eu: string | null;
  /** Só Dono/Administrador arrasta: para os outros a alça nem aparece. */
  podeArrastar: boolean;
  arraste: ArrasteDaSala;
  aoGerenciar: (codigo: string) => void;
  aoRecolherParticipantes: (codigo: string) => void;
}

/** O estado em palavras: serve ao leitor de tela e aos testes. */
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
  // Só salas de voz têm participantes; sala de texto é canal e não entra aqui.
  const estado = estadoDe(pessoa);
  // `data-estado` é contrato interno (o CSS lê "transmitindo"); o título é
  // texto de interface e acompanha o idioma.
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
 * Uma sala na lista: alça de arraste, glifo, nome, contagem (nas de voz) e as
 * ações que aparecem por cima da linha ao passar o mouse. O realce é da linha
 * inteira — inclusive a alça e as ações —, e não só do botão do nome.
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
            // Clique é o gesto que o navegador aceita para pedir a permissão de aviso.
            void pedirPermissaoDeNotificacao();
            // Sala de texto é canal: abre no centro e mantém a chamada.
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
          {/* Permissões: só para quem gerencia (Dono, Administrador,
              `gerenciar_salas` ou criador). */}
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

          {/* Ler o chat sem entrar: só nas salas de voz sem senha. */}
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

