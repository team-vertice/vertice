import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useFloatingPanel } from "@/hooks/useFloatingPanel";
import { estilosSeguros } from "@/lib/button-styles";
import { acionarBotao } from "@/lib/runtime";
import { svgSeguro } from "@/lib/svg";
import { textParts } from "@/lib/text-with-buttons";
import {
  ehBotaoDeTexto,
  type ButtonAction,
  type BotButton,
  type TextButton,
} from "@/types/domain";

interface Props {
  /**
 * Bot ID without the `bot:` prefix (this is what the server expects).
 */
  botId: string;
  nome: string;
  botoes: BotButton[];
}

/**
 * How long the button is "sending" after clicking (the server responds first).
 */
const ESPERA_DO_CLIQUE = 1200;

/**
 * Icon of an action (sanitized), when it has one.
 */
function IconeDaAcao({ acao }: { acao: ButtonAction }) {
  const svg = svgSeguro(acao.Icone);
  if (!svg) return null;
  return (
    <span
      className="participant-botao-icone"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/**
 * The buttons that the bot places on the card itself.
 *
 * The **icon** item triggers the action directly. The **text** item shows the text
 * on the card and opens a popup where the same text appears with each `[chave]`
 * replaced by the button on that key — that's where the action is triggered.
 */
export function BotoesDoBot({ botId, nome: name, botoes }: Props) {
  const { t } = useTranslation();
  const [enviando, setEnviando] = useState<string | null>(null);
  const [aberto, setAberto] = useState<{ texto: TextButton; ancora: DOMRect } | null>(
    null,
  );

  const acionar = (action: string) => {
    setEnviando(action);
    acionarBotao(botId, action);
    window.setTimeout(
      () => setEnviando((atual) => (atual === action ? null : atual)),
      ESPERA_DO_CLIQUE,
    );
  };

  if (!botoes.length) return null;

  return (
    <div className="participant-botoes" data-testid={`botoes-${botId}`}>
      {botoes.map((botao, indice) => {
        if (ehBotaoDeTexto(botao)) {
          const keys = Object.values(botao.actions);
          const rotuloDoCard = botao.label;
          const svgDoCard = svgSeguro(botao.Icone);
          const open = (event: MouseEvent<HTMLButtonElement>) => {
            const ancora = event.currentTarget.getBoundingClientRect();
            setAberto((atual) => (atual ? null : { texto: botao, ancora }));
          };
          const title = keys.map((acao) => acao.actionText ?? acao.action).join(" · ");
          // Icon and/or label change the display of the text on the card; without both,
          // the line of text (with the braces as a clue) is what appears.
          if (svgDoCard || rotuloDoCard)
            return (
              <button
                key={`texto-${indice}`}
                type="button"
                className={
                  svgDoCard && !rotuloDoCard
                    ? "participant-botao"
                    : "participant-botao-rotulo"
                }
                title={title}
                aria-label={
                  rotuloDoCard ?? t("call.bot.openActions", { nome: name })
                }
                aria-haspopup="dialog"
                data-testid={`botao-texto-${indice}`}
                onClick={open}
              >
                {svgDoCard ? (
                  <span
                    className="participant-botao-icone"
                    dangerouslySetInnerHTML={{ __html: svgDoCard }}
                  />
                ) : null}
                {rotuloDoCard ? <em>{rotuloDoCard}</em> : null}
              </button>
            );
          return (
            <button
              key={`texto-${indice}`}
              type="button"
              className="participant-botao-texto"
              title={title}
              aria-label={t("call.bot.openActions", { nome: name })}
              aria-haspopup="dialog"
              data-testid={`botao-texto-${indice}`}
              onClick={open}
            >
              {textParts(botao.texto, botao.actions).map((parte, posicao) =>
                parte.tipo === "texto" ? (
                  <span key={posicao}>{parte.valor}</span>
                ) : (
                  // On the card, the badge is just a clue as to what the popup contains.
                  <span key={posicao} className="participant-botao-chave">
                    {parte.acao.actionText ?? parte.chave}
                  </span>
                ),
              )}
            </button>
          );
        }

        const label = botao.actionText ?? botao.action;
        return (
          <button
            key={botao.action}
            type="button"
            className="participant-botao"
            title={`${label} — ${name}`}
            aria-label={`${label} — ${name}`}
            data-testid={`botao-${botao.action}`}
            disabled={enviando === botao.action}
            style={estilosSeguros(botao.styles)}
            onClick={() => acionar(botao.action)}
          >
            <IconeDaAcao acao={botao} />
          </button>
        );
      })}

      {aberto ? (
        <PopupDoTexto
          texto={aberto.texto}
          ancora={aberto.ancora}
          nome={name}
          enviando={enviando}
          aoAcionar={acionar}
          aoFechar={() => setAberto(null)}
        />
      ) : null}
    </div>
  );
}

/**
 * The text item popup: the text with the `[chave]` replaced by the buttons.
 * Each button triggers the action of its key and closes the popup.
 */
function PopupDoTexto({
  texto: text,
  ancora,
  nome: name,
  enviando,
  aoAcionar,
  aoFechar,
}: {
  texto: TextButton;
  ancora: DOMRect;
  nome: string;
  enviando: string | null;
  aoAcionar: (action: string) => void;
  aoFechar: () => void;
}) {
  const { t } = useTranslation();
  const first = useRef<HTMLButtonElement>(null);
  const { painel: panel, estilo } = useFloatingPanel<HTMLDivElement>(ancora, aoFechar);

  useEffect(() => {
    first.current?.focus();
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") aoFechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aoFechar]);

  let primeiroBotao = true;

  return createPortal(
    <div
      className="floating-panel participant-botoes-popover"
      role="dialog"
      aria-label={t("call.bot.actions", { nome: name })}
      ref={panel}
      style={estilo}
      data-testid="botoes-do-bot"
    >
      <p className="participant-botoes-texto">
        {textParts(text.texto, text.actions).map((parte, posicao) => {
          if (parte.tipo === "texto") return <span key={posicao}>{parte.valor}</span>;
          const label = parte.acao.actionText ?? parte.acao.action;
          const ref = primeiroBotao ? first : undefined;
          primeiroBotao = false;
          return (
            <button
              key={posicao}
              ref={ref}
              type="button"
              className="participant-botao-acao"
              title={label}
              aria-label={label}
              data-testid={`botao-${parte.acao.action}`}
              disabled={enviando === parte.acao.action}
              style={estilosSeguros(parte.acao.styles)}
              onClick={() => {
                aoAcionar(parte.acao.action);
                aoFechar();
              }}
            >
              <IconeDaAcao acao={parte.acao} />
              {parte.acao.actionText ? <em>{parte.acao.actionText}</em> : null}
            </button>
          );
        })}
      </p>
    </div>,
    document.body,
  );
}
