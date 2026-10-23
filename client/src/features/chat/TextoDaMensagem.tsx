import "./TextoDaMensagem.css";
import { useMemo, useState, type ReactNode } from "react";
import { colorir } from "@/lib/chat/destaque";
import type { Bloco, Trecho } from "@/lib/chat/markdown";

function TrechoDoTexto({ trecho }: { trecho: Trecho }): ReactNode {
  switch (trecho.tipo) {
    case "texto":
      return trecho.valor;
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
      return <strong>{trechosDe(trecho.filhos)}</strong>;
    case "italico":
      return <em>{trechosDe(trecho.filhos)}</em>;
    case "riscado":
      return <s>{trechosDe(trecho.filhos)}</s>;
  }
}

const trechosDe = (trechos: Trecho[]) =>
  trechos.map((trecho, i) => <TrechoDoTexto key={i} trecho={trecho} />);

function BlocoDeCodigo({ linguagem, codigo }: { linguagem: string | null; codigo: string }) {
  const [copiado, setCopiado] = useState(false);
  const cores = useMemo(() => colorir(codigo, linguagem), [codigo, linguagem]);
  return (
    <div className="chat-code-block">
      <div className="chat-code-bar">
        <span>{linguagem ?? "código"}</span>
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
          {copiado ? "copiado" : "copiar"}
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
export function TextoDaMensagem({ blocos }: { blocos: Bloco[] }) {
  return (
    <div className="chat-text">
      {blocos.map((bloco, i) =>
        bloco.tipo === "codigo" ? (
          <BlocoDeCodigo key={i} linguagem={bloco.linguagem} codigo={bloco.codigo} />
        ) : bloco.tipo === "citacao" ? (
          <blockquote key={i}>{trechosDe(bloco.conteudo)}</blockquote>
        ) : (
          <p key={i}>{trechosDe(bloco.conteudo)}</p>
        ),
      )}
    </div>
  );
}
