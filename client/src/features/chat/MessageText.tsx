import "./MessageText.css";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { highlight } from "@/lib/chat/highlight";
import type { MarkdownBlock, Snippet } from "@/lib/chat/markdown";
import { highlightMentions } from "./mentions";

/**
 * Who can be mentioned in this conversation. It comes from the list of those who view the channel:
 * mention of someone who is not there (or a name typed by hand without the `@handle`) is plain
 * text — the same thing the server does when notifying someone.
 */
export interface MentionHighlights {
  handles: readonly string[];
  myHandle?: string | null;
}

/** A bot command at the start of a message (`!tocar`, `/play`…). */
export interface HighlightedCommand {
  prefix: string;
  name: string;
}

const NO_HIGHLIGHTS: MentionHighlights = { handles: [] };

/**
 * Common text, with the mentions that exist painted in green.
 */
function TextWithMentions({
  value,
  highlights,
}: {
  value: string;
  highlights: MentionHighlights;
}): ReactNode {
  const pieces = highlightMentions(value, highlights.handles, highlights.myHandle);
  if (pieces.length === 1 && !pieces[0]!.mention) return value;
  return pieces.map((piece, i) =>
    piece.mention ? (
      <span
        key={i}
        className={`chat-mention-highlight${piece.mention === "mine" ? " is-minha" : ""}`}
        data-testid={`mention-in-text-${piece.mention}`}
      >
        {piece.text}
      </span>
    ) : (
      piece.text
    ),
  );
}

/** Plain text that starts with a known command: prefix green, name yellow. */
function TextWithCommand({
  value,
  command,
  highlights,
}: {
  value: string;
  command: HighlightedCommand;
  highlights: MentionHighlights;
}): ReactNode {
  const complete = `${command.prefix}${command.name}`;
  if (!value.toLowerCase().startsWith(complete.toLowerCase())) {
    return <TextWithMentions value={value} highlights={highlights} />;
  }
  const after = value.charAt(complete.length);
  if (after && !/\s/.test(after)) {
    return <TextWithMentions value={value} highlights={highlights} />;
  }
  return (
    <>
      <span className="chat-command-highlight__prefix">
        {value.slice(0, command.prefix.length)}
      </span>
      <span className="chat-command-highlight__name">
        {value.slice(command.prefix.length, complete.length)}
      </span>
      <TextWithMentions value={value.slice(complete.length)} highlights={highlights} />
    </>
  );
}

function TextSnippet({
  snippet,
  highlights,
  command,
}: {
  snippet: Snippet;
  highlights: MentionHighlights;
  command?: HighlightedCommand;
}): ReactNode {
  switch (snippet.type) {
    case "text":
      return command ? (
        <TextWithCommand value={snippet.value} command={command} highlights={highlights} />
      ) : (
        <TextWithMentions value={snippet.value} highlights={highlights} />
      );
    case "link":
      // On the desktop, opening in another tab goes to the system browser.
      return (
        <a href={snippet.url} target="_blank" rel="noreferrer noopener">
          {snippet.url}
        </a>
      );
    case "code":
      return <code className="chat-code-inline">{snippet.value}</code>;
    case "bold":
      return <strong>{renderSnippets(snippet.children, highlights)}</strong>;
    case "italic":
      return <em>{renderSnippets(snippet.children, highlights)}</em>;
    case "strikethrough":
      return <s>{renderSnippets(snippet.children, highlights)}</s>;
  }
}

const renderSnippets = (
  snippets: Snippet[],
  highlights: MentionHighlights,
  command?: HighlightedCommand,
) =>
  snippets.map((snippet, i) => (
    <TextSnippet
      key={i}
      snippet={snippet}
      highlights={highlights}
      command={i === 0 ? command : undefined}
    />
  ));

function CodeBlock({ language, code }: { language: string | null; code: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const colors = useMemo(() => highlight(code, language), [code, language]);
  return (
    <div className="chat-code-block">
      <div className="chat-code-bar">
        <span>{language ?? t("chat.text.code")}</span>
        <button
          type="button"
          className="chat-ghost"
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? t("chat.text.copied") : t("chat.text.copy")}
        </button>
      </div>
      <pre>
        {colors ? (
          // Safe: highlight.js escapes the code before coloring (see lib/chat/highlight).
          <code className="hljs" dangerouslySetInnerHTML={{ __html: colors }} />
        ) : (
          <code>{code}</code>
        )}
      </pre>
    </div>
  );
}

/**
 * The text of a message, already interpreted as markdown.
 */
export function MessageText({
  blocks,
  highlights = NO_HIGHLIGHTS,
  command,
}: {
  blocks: MarkdownBlock[];
  highlights?: MentionHighlights;
  command?: HighlightedCommand;
}) {
  return (
    <div className="chat-text">
      {blocks.map((block, i) =>
        block.type === "code" ? (
          <CodeBlock key={i} language={block.language} code={block.code} />
        ) : block.type === "quote" ? (
          <blockquote key={i}>
            {renderSnippets(block.content, highlights, i === 0 ? command : undefined)}
          </blockquote>
        ) : (
          <p key={i}>
            {renderSnippets(block.content, highlights, i === 0 ? command : undefined)}
          </p>
        ),
      )}
    </div>
  );
}
