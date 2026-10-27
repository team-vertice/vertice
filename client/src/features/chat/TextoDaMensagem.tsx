import "./TextoDaMensagem.css";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { colorir } from "@/lib/chat/destaque";
import type { Bloco, Trecho } from "@/lib/chat/markdown";
import { realcarMencoes } from "./mencoes";

/**
 * Quem pode ser mencionado nesta conversa. Vem da lista de quem enxerga o canal:
 * menção a quem não está ali (ou nome digitado à mão sem o `@handle`) é texto
 * comum — o mesmo que o servidor faz ao avisar alguém.
 */
export interface DestaquesDeMencao {
  handles: readonly string[];
  meuHandle?: string | null;
}

const SEM_DESTAQUES: DestaquesDeMencao = { handles: [] };

/** Texto comum, com as menções que existem pintadas de verde. */
function TextoComMencoes({
  valor,
  destaques,
}: {
  valor: string;
  destaques: DestaquesDeMencao;
}): ReactNode {
  const pedacos = realcarMencoes(valor, destaques.handles, destaques.meuHandle);
  if (pedacos.length === 1 && !pedacos[0]!.mencao) return valor;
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
  trecho: Trecho;
  destaques: DestaquesDeMencao;
}): ReactNode {
  switch (trecho.tipo) {
    case "texto":
      return <TextoComMencoes valor={trecho.valor} destaques={destaques} />;
    case "link":
      // No desktop, abrir em outra aba vai para o navegador do sistema.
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

const trechosDe = (trechos: Trecho[], destaques: DestaquesDeMencao) =>
  trechos.map((trecho, i) => (
    <TrechoDoTexto key={i} trecho={trecho} destaques={destaques} />
  ));

function BlocoDeCodigo({ linguagem, codigo }: { linguagem: string | null; codigo: string }) {
  const { t } = useTranslation();
  const [copiado, setCopiado] = useState(false);
  const cores = useMemo(() => colorir(codigo, linguagem), [codigo, linguagem]);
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
        {cores ? (
          // Seguro: o highlight.js escapa o código antes de colorir (ver lib/chat/destaque).
          <code className="hljs" dangerouslySetInnerHTML={{ __html: cores }} />
        ) : (
          <code>{codigo}</code>
        )}
      </pre>
    </div>
  );
}

/** O texto de uma mensagem, já interpretado como markdown. */
export function TextoDaMensagem({
  blocos,
  destaques = SEM_DESTAQUES,
}: {
  blocos: Bloco[];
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
