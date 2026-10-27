import "./ListaDePessoas.css";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { ListaDePessoas, useOnlineNoCanal } from "./ListaDePessoas";

/**
 * Quem enxerga o canal numa gaveta igual à do chat: mesma largura, mesmo
 * encaixe na borda, mesma animação e o mesmo cabeçalho (título no lugar das
 * abas). Na sala de texto ela abre pela bolinha; dentro de uma sala de voz, a
 * mesma lista aparece na aba Pessoas da `GavetaDoChat`.
 */
export function GavetaDePessoas({
  code,
  aberta,
  aoFechar,
}: {
  code: string;
  aberta: boolean;
  aoFechar: () => void;
}) {
  const { t } = useTranslation();
  const online = useOnlineNoCanal(code);

  // Como a gaveta do chat: empurra a sala em vez de cobri-la, para a conversa
  // e os controles da chamada continuarem à mão.
  useEffect(() => {
    document.body.classList.toggle("pessoas-aberto", aberta);
    return () => document.body.classList.remove("pessoas-aberto");
  }, [aberta]);

  // Esc fecha, igual à gaveta do chat.
  useEffect(() => {
    if (!aberta) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") aoFechar();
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
          <span className="people-drawer__titulo" data-testid="titulo-quem-enxerga">
            {t("chat.people.drawerTitle")}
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
      <ListaDePessoas code={code} />
    </aside>
  );
}
