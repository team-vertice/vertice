import "./MessageText.css";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { highlight } from "@/lib/chat/highlight";
import type { MarkdownBlock, Snippet } from "@/lib/chat/markdown";
import { realcarMencoes } from "./mentions";

/**
 * Who can be mentioned in this conversation. It comes from the list of those who view the channel:
 * mention of someone who is not there (or name typed by hand without the `@handle`) is text
 * common — the same thing the server does when notifying someone.
 */
export interface DestaquesDeMencao {
  handles: readonly string[];
  meuHandle?: string | null;
}

const SEM_DESTAQUES: DestaquesDeMencao = { handles: [] };

/**
 * Common text, with the mentions that exist painted in green.
 */
function TextoComMencoes({
  valor: value,
  destaques,
}: {
  valor: string;
  destaques: DestaquesDeMencao;
}): ReactNode {
  const pedacos = realcarMencoes(value, destaques.handles, destaques.meuHandle);
  if (pedacos.length === 1 && !pedacos[0]!.mencao) return value;
  return pedacos.map((pedaco, i) =>
    pedaco.mencao ? (
      <span
        key={i}
        className={`chat-mencao-realce${pedaco.mencao === "minha" ? " is-minha" : ""}`}
        data-testid={`mencao-no-texto-${pedaco.mencao}`}
      >
        {pedaco.texto}
      </span>
    ) : (
      pedaco.texto
    ),
  );
}

function TrechoDoTexto({
  trecho,
  destaques,
}: {
  trecho: Snippet;
  destaques: DestaquesDeMencao;
}): ReactNode {
  switch (trecho.tipo) {
    case "texto":
      return <TextoComMencoes valor={trecho.valor} destaques={destaques} />;
    case "link":
      // On the desktop, opening in another tab goes to the system browser.
      return (
        <a href={trecho.url} target="_blank" rel="noreferrer noopener">
          {trecho.url}
        </a>
      );
    case "codigo":
      return <code className="chat-code-inline">{trecho.valor}</code>;
    case "negrito":
      return <strong>{trechosDe(trecho.filhos, destaques)}</strong>;
    case "italico":
      return <em>{trechosDe(trecho.filhos, destaques)}</em>;
    case "riscado":
      return <s>{trechosDe(trecho.filhos, destaques)}</s>;
  }
}

const trechosDe = (trechos: Snippet[], destaques: DestaquesDeMencao) =>
  trechos.map((trecho, i) => (
    <TrechoDoTexto key={i} trecho={trecho} destaques={destaques} />
  ));

function BlocoDeCodigo({ linguagem, codigo }: { linguagem: string | null; codigo: string }) {
  const { t } = useTranslation();
  const [copiado, setCopiado] = useState(false);
  const colors = useMemo(() => highlight(codigo, linguagem), [codigo, linguagem]);
  return (
    <div className="chat-code-block">
      <div className="chat-code-bar">
        <span>{linguagem ?? t("chat.text.code")}</span>
        <button
          type="button"
          className="chat-ghost"
          onClick={() => {
            void navigator.clipboard?.writeText(codigo).then(() => {
              setCopiado(true);
              setTimeout(() => setCopiado(false), 1500);
            });
          }}
        >
          {copiado ? t("chat.text.copied") : t("chat.text.copy")}
        </button>
      </div>
      <pre>
        {colors ? (
          // Safe: highlight.js escapes the code before coloring (see lib/chat/highlight).
          <code className="hljs" dangerouslySetInnerHTML={{ __html: colors }} />
        ) : (
          <code>{codigo}</code>
        )}
      </pre>
    </div>
  );
}

/**
 * The text of a message, already interpreted as markdown.
 */
export function TextoDaMensagem({
  blocos,
  destaques = SEM_DESTAQUES,
}: {
  blocos: MarkdownBlock[];
  destaques?: DestaquesDeMencao;
}) {
  return (
    <div className="chat-text">
      {blocos.map((bloco, i) =>
        bloco.tipo === "codigo" ? (
          <BlocoDeCodigo key={i} linguagem={bloco.linguagem} codigo={bloco.codigo} />
        ) : bloco.tipo === "citacao" ? (
          <blockquote key={i}>{trechosDe(bloco.conteudo, destaques)}</blockquote>
        ) : (
          <p key={i}>{trechosDe(bloco.conteudo, destaques)}</p>
        ),
      )}
    </div>
  );
}
