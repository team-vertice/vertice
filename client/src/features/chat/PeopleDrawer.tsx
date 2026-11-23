import "./PeopleList.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { usePeople } from "@/stores/people";
import { ListaDePessoas } from "./PeopleList";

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
  const [aba, setAba] = useState<"todos" | "usuarios" | "bots">("todos");
  const pessoas = usePeople((state) => state.listas[code ?? ""]) ?? [];
  const usuarios = pessoas.filter((pessoa) => !pessoa.bot).length;
  const bots = pessoas.filter((pessoa) => pessoa.bot).length;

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
        <div className="chat-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={aba === "todos"}
            data-testid="aba-todos"
            onClick={() => setAba("todos")}
          >
            {t("chat.people.todosTab")} · {pessoas.length}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "usuarios"}
            data-testid="aba-usuarios"
            onClick={() => setAba("usuarios")}
          >
            {t("chat.people.usersTab")} · {usuarios}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "bots"}
            data-testid="aba-bots"
            onClick={() => setAba("bots")}
          >
            {t("chat.people.botsTab")} · {bots}
          </button>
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
      {aberta && <ListaDePessoas code={code} filtro={aba} />}
    </aside>
  );
}
