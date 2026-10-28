import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { usePainelFlutuante } from "@/hooks/usePainelFlutuante";
import { estilosSeguros } from "@/lib/estilos-de-botao";
import { acionarBotao } from "@/lib/runtime";
import { svgSeguro } from "@/lib/svg";
import { partesDoTexto } from "@/lib/texto-com-botoes";
import {
  ehBotaoDeTexto,
  type AcaoDeBotao,
  type BotaoDeBot,
  type BotaoDeTexto,
} from "@/types/domain";

interface Props {
  /**
 * Bot ID without the `bot:` prefix (this is what the server expects).
 */
  botId: string;
  nome: string;
  botoes: BotaoDeBot[];
}

/**
 * How long the button is "sending" after clicking (the server responds first).
 */
const ESPERA_DO_CLIQUE = 1200;

/**
 * Icon of an action (sanitized), when it has one.
 */
function IconeDaAcao({ acao }: { acao: AcaoDeBotao }) {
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
export function BotoesDoBot({ botId, nome, botoes }: Props) {
  const { t } = useTranslation();
  const [enviando, setEnviando] = useState<string | null>(null);
  const [aberto, setAberto] = useState<{ texto: BotaoDeTexto; ancora: DOMRect } | null>(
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
          const chaves = Object.values(botao.actions);
          const rotuloDoCard = botao.label;
          const svgDoCard = svgSeguro(botao.Icone);
          const abrir = (evento: MouseEvent<HTMLButtonElement>) => {
            const ancora = evento.currentTarget.getBoundingClientRect();
            setAberto((atual) => (atual ? null : { texto: botao, ancora }));
          };
          const titulo = chaves.map((acao) => acao.actionText ?? acao.action).join(" · ");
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
                title={titulo}
                aria-label={
                  rotuloDoCard ?? t("call.bot.openActions", { nome })
                }
                aria-haspopup="dialog"
                data-testid={`botao-texto-${indice}`}
                onClick={abrir}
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
              title={titulo}
              aria-label={t("call.bot.openActions", { nome })}
              aria-haspopup="dialog"
              data-testid={`botao-texto-${indice}`}
              onClick={abrir}
            >
              {partesDoTexto(botao.texto, botao.actions).map((parte, posicao) =>
                parte.tipo === "texto" ? (
                  <span key={posicao}>{parte.valor}</span>
                ) : (
                  // On the card, the brand is just a clue as to what the popup has.
                  <span key={posicao} className="participant-botao-chave">
                    {parte.acao.actionText ?? parte.chave}
                  </span>
                ),
              )}
            </button>
          );
        }

        const rotulo = botao.actionText ?? botao.action;
        return (
          <button
            key={botao.action}
            type="button"
            className="participant-botao"
            title={`${rotulo} — ${nome}`}
            aria-label={`${rotulo} — ${nome}`}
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
          nome={nome}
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
  texto,
  ancora,
  nome,
  enviando,
  aoAcionar,
  aoFechar,
}: {
  texto: BotaoDeTexto;
  ancora: DOMRect;
  nome: string;
  enviando: string | null;
  aoAcionar: (action: string) => void;
  aoFechar: () => void;
}) {
  const { t } = useTranslation();
  const primeiro = useRef<HTMLButtonElement>(null);
  const { painel, estilo } = usePainelFlutuante<HTMLDivElement>(ancora, aoFechar);

  useEffect(() => {
    primeiro.current?.focus();
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") aoFechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aoFechar]);

  let primeiroBotao = true;

  return createPortal(
    <div
      className="floating-panel participant-botoes-popover"
      role="dialog"
      aria-label={t("call.bot.actions", { nome })}
      ref={painel}
      style={estilo}
      data-testid="botoes-do-bot"
    >
      <p className="participant-botoes-texto">
        {partesDoTexto(texto.texto, texto.actions).map((parte, posicao) => {
          if (parte.tipo === "texto") return <span key={posicao}>{parte.valor}</span>;
          const rotulo = parte.acao.actionText ?? parte.acao.action;
          const ref = primeiroBotao ? primeiro : undefined;
          primeiroBotao = false;
          return (
            <button
              key={posicao}
              ref={ref}
              type="button"
              className="participant-botao-acao"
              title={rotulo}
              aria-label={rotulo}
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
