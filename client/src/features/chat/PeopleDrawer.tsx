import "./PeopleList.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { TabBar } from "@/components/TabBar";
import { usePeople } from "@/stores/people";
import { PeopleList } from "./PeopleList";

/**
 * Who sees the channel in a drawer like the chat: same width, same
 * snap to the edge, same animation and the same header (title instead of
 * tabs). In the text room it opens through the ball; inside a voice room, the
 * same list appears in the People tab of `ChatDrawer`.
 */
export function PeopleDrawer({
  code,
  open,
  onClose,
}: {
  code?: string;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"all" | "users" | "bots">("all");
  const people = usePeople((state) => state.lists[code ?? ""]) ?? [];
  const users = people.filter((person) => !person.bot).length;
  const bots = people.filter((person) => person.bot).length;

  // Like the chat drawer: pushes the room, rather than covering it, into the conversation
  // and call controls remain at hand.
  useEffect(() => {
    document.body.classList.toggle("pessoas-aberto", open);
    return () => document.body.classList.remove("pessoas-aberto");
  }, [open]);

  // Esc closes, just like the chat drawer.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <aside
      className={`chat-drawer lado-direita people-drawer${open ? " is-open" : ""}`}
      aria-label={t("chat.people.drawerAria")}
      aria-hidden={!open}
      data-testid="pessoas-do-canal"
      data-aberta={open}
    >
      <header className="chat-header">
        <TabBar
          items={[
            {
              id: "all" as const,
              label: `${t("chat.people.todosTab")} · ${people.length}`,
              testId: "aba-todos",
            },
            {
              id: "users" as const,
              label: `${t("chat.people.usersTab")} · ${users}`,
              testId: "aba-usuarios",
            },
            {
              id: "bots" as const,
              label: `${t("chat.people.botsTab")} · ${bots}`,
              testId: "aba-bots",
            },
          ]}
          value={tab}
          onChange={setTab}
        />
        <div className="chat-header-actions">
          <button
            type="button"
            className="chat-icon-button"
            title={t("chat.people.closeTitle")}
            aria-label={t("chat.people.closeAria")}
            data-testid="fechar-pessoas-do-canal"
            onClick={onClose}
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      </header>
      {open && <PeopleList code={code} filter={tab} />}
    </aside>
  );
}
