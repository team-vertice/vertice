import { useEffect, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { useFloatingPanel } from "@/hooks/useFloatingPanel";
import {
  naoLidas,
  useNotifications,
  type AppNotification,
} from "@/stores/notifications";
import { IoNotificationsOutline } from "react-icons/io5";

const chaveDoTipo = {
  atencao: "attention",
  mensagem: "message",
  mencao: "mention",
} as const;
import { PiVibrate } from "react-icons/pi";

/**
 * Bell in the top bar: opens the in-app notification center. It exists on the
 * web too, not only in the Capacitor app.
 */
export function SinoDeNotificacoes({
  aoAbrir,
}: {
  aoAbrir?: (item: AppNotification) => void;
}) {
  const { t } = useTranslation();
  const itens = useNotifications((state) => state.itens);
  const total = naoLidas(itens);
  const [ancora, setAncora] = useState<DOMRect | null>(null);

  const alternar = (event: MouseEvent<HTMLButtonElement>) => {
    if (ancora) {
      setAncora(null);
      return;
    }
    useNotifications.getState().marcarTodasLidas();
    setAncora(event.currentTarget.getBoundingClientRect());
  };

  return (
    <>
      <button
        type="button"
        className={`notification-bell${ancora ? " is-open" : ""}`}
        aria-label={
          total
            ? t("notifications.unreadAria", { count: total })
            : t("notifications.title")
        }
        aria-haspopup="dialog"
        aria-expanded={Boolean(ancora)}
        title={t("notifications.title")}
        data-testid="sino-notificacoes"
        onClick={alternar}
      >
        <IoNotificationsOutline size={20} />
        {total > 0 && (
          <span className="notification-badge" data-testid="nao-lidas-sino">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </button>
      {ancora ? (
        <PainelDeNotificacoes
          ancora={ancora}
          itens={itens}
          aoFechar={() => setAncora(null)}
          aoAbrir={aoAbrir}
        />
      ) : null}
    </>
  );
}

function PainelDeNotificacoes({
  ancora,
  itens,
  aoFechar,
  aoAbrir,
}: {
  ancora: DOMRect;
  itens: AppNotification[];
  aoFechar: () => void;
  aoAbrir?: (item: AppNotification) => void;
}) {
  const { t, i18n } = useTranslation();
  const { painel: panel, estilo } = useFloatingPanel<HTMLDivElement>(
    ancora,
    aoFechar,
    itens.length,
  );

  useEffect(() => {
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") aoFechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aoFechar]);

  const hora = (quando: number) =>
    new Intl.DateTimeFormat(i18n.language, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(quando));

  return createPortal(
    <section
      ref={panel}
      className="floating-panel notifications-panel"
      role="dialog"
      aria-label={t("notifications.title")}
      style={estilo}
      data-testid="painel-notificacoes"
    >
      <header className="notifications-header">
        <h3>{t("notifications.title")}</h3>
        <button
          type="button"
          className="notifications-clear"
          data-testid="limpar-notificacoes"
          disabled={!itens.length}
          onClick={() => useNotifications.getState().limpar()}
        >
          {t("notifications.clear")}
        </button>
      </header>

      {itens.length === 0 ? (
        <p className="notifications-empty" data-testid="notificacoes-vazias">
          {t("notifications.empty")}
        </p>
      ) : (
        <ul className="notifications-list">
          {itens.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="notification-item"
                data-testid={`notificacao-${item.id}`}
                data-tipo={item.tipo}
                data-sala={item.sala?.code}
                data-autor={item.autorId}
                title={
                  item.sala
                    ? t("notifications.openRoom")
                    : t("notifications.title")
                }
                onClick={() => {
                  useNotifications.getState().marcarLida(item.id);
                  aoAbrir?.(item);
                  aoFechar();
                }}
              >
                <span className={`notification-icon is-${item.tipo}`}>
                  {item.tipo === "atencao" ? (
                    <PiVibrate size={16} />
                  ) : (
                    <Icone nome="chat" tamanho={16} />
                  )}
                </span>
                <span className="notification-copy">
                  <span className="notification-line">
                    <strong>
                      {item.autorNome ??
                        item.titulo ??
                        t("notifications.someoneCalledAttention")}
                    </strong>
                    <small>
                      {t(`notifications.kinds.${chaveDoTipo[item.tipo]}`)}
                    </small>
                  </span>
                  <span className="notification-text">{item.texto}</span>
                  <span className="notification-meta">
                    {item.sala?.name ? `${item.sala.name} · ` : ""}
                    {hora(item.criadaEm)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>,
    document.body,
  );
}
