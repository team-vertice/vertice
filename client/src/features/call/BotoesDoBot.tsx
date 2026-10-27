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
  /** Id do bot sem o prefixo `bot:` (é o que o servidor espera). */
  botId: string;
  nome: string;
  botoes: BotaoDeBot[];
}

/** Quanto tempo o botão fica "enviando" depois do clique (o servidor responde antes). */
const ESPERA_DO_CLIQUE = 1200;

/** Ícone de uma ação (sanitizado), quando ela tem um. */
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
 * Os botões que o bot põe no próprio card.
 *
 * O item de **ícone** dispara a ação direto. O item de **texto** mostra o texto
 * no card e abre um popup onde o mesmo texto aparece com cada `[chave]`
 * substituído pelo botão daquela chave — é ali que a ação é disparada.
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
          // Ícone e/ou rótulo trocam a exibição do texto no card; sem os dois,
          // a linha do texto (com as chaves como pista) é o que aparece.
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
                  // No card a marca é só uma pista do que o popup tem.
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
 * O popup do item de texto: o texto com os `[chave]` trocados pelos botões.
 * Cada botão dispara a ação da sua chave e fecha o popup.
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
