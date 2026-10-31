import "./PeopleList.css";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { ListaDePessoas, useOnlineInChannel } from "./PeopleList";

/**
 * Who sees the channel in a drawer like the chat: same width, same
 * snap to the edge, same animation and the same header (title instead of
 * tabs). In the text room it opens through the ball; inside a voice room, the
 * The same list appears in the People tab of `GavetaDoChat`.
 */
export function GavetaDePessoas({
  code,
  aberta,
  aoFechar,
}: {
  code?: string;
  aberta: boolean;
  aoFechar: () => void;
}) {
  const { t } = useTranslation();
  const online = useOnlineInChannel(code ?? null);

  // Like the chat drawer: pushes the room, rather than covering it, into the conversation
  // and call controls remain at hand.
  useEffect(() => {
    document.body.classList.toggle("pessoas-aberto", aberta);
    return () => document.body.classList.remove("pessoas-aberto");
  }, [aberta]);

  // Esc closes, just like the chat drawer.
  useEffect(() => {
    if (!aberta) return;
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") aoFechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aberta, aoFechar]);

  return (
    <aside
      className={`chat-drawer lado-direita people-drawer${aberta ? " is-open" : ""}`}
      aria-label={t("chat.people.drawerAria")}
      aria-hidden={!aberta}
      data-testid="pessoas-do-canal"
      data-aberta={aberta}
    >
      <header className="chat-header">
        <div className="chat-tabs">
          <span
            className="people-drawer__titulo"
            data-testid="titulo-quem-enxerga"
          >
            {t(code ? "chat.people.drawerTitle" : "chat.people.serverTitle")}
            {online > 0 ? ` · ${online}` : ""}
          </span>
        </div>
        <div className="chat-header-actions">
          <button
            type="button"
            className="chat-icon-button"
            title={t("chat.people.closeTitle")}
            aria-label={t("chat.people.closeAria")}
            data-testid="fechar-pessoas-do-canal"
            onClick={aoFechar}
          >
            <Icone nome="fechar" tamanho={18} />
          </button>
        </div>
      </header>
      {aberta && <ListaDePessoas code={code} />}
    </aside>
  );
}
