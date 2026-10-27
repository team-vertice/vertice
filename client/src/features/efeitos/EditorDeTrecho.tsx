import { useEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  moverFim,
  moverInicio,
  moverTrecho,
  picos,
  type Trecho,
} from "@/lib/efeitos/audio";

interface Props {
  buffer: AudioBuffer;
  trecho: Trecho;
  aoMudar: (trecho: Trecho) => void;
}

const BARRAS = 160;
const ALTURA = 64;
const PASSO_DO_TECLADO_S = 0.1;

/**
 * Forma de onda com a janela escolhida. As duas alças ajustam início e fim, o
 * miolo desliza a janela inteira; a janela nunca passa de 10 s.
 */
export function EditorDeTrecho({ buffer, trecho, aoMudar }: Props) {
  const { t } = useTranslation();
  const tela = useRef<HTMLCanvasElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const duracao = buffer.duration;
  const alturas = useMemo(() => picos(buffer, BARRAS), [buffer]);

  useEffect(() => {
    const contexto = tela.current?.getContext("2d");
    if (!contexto) return;
    contexto.clearRect(0, 0, BARRAS * 3, ALTURA);
    alturas.forEach((altura, i) => {
      const dentro = (i + 0.5) / BARRAS >= trecho.inicio / duracao && (i + 0.5) / BARRAS <= trecho.fim / duracao;
      contexto.fillStyle = dentro ? "rgba(199, 242, 119, 0.95)" : "rgba(142, 147, 142, 0.45)";
      const h = Math.max(2, altura * (ALTURA - 6));
      contexto.fillRect(i * 3, (ALTURA - h) / 2, 2, h);
    });
  }, [alturas, trecho, duracao]);

  function arrastar(modo: "inicio" | "fim" | "janela") {
    return (evento: PointerEvent) => {
      evento.preventDefault();
      const largura = caixa.current?.getBoundingClientRect().width || 1;
      const x0 = evento.clientX;
      const base = trecho;
      const mover = (ev: globalThis.PointerEvent) => {
        const delta = ((ev.clientX - x0) / largura) * duracao;
        if (modo === "inicio") aoMudar(moverInicio(base.inicio + delta, base.fim));
        else if (modo === "fim") aoMudar(moverFim(base.fim + delta, base.inicio, duracao));
        else aoMudar(moverTrecho(base, delta, duracao));
      };
      const soltar = () => {
        window.removeEventListener("pointermove", mover);
        window.removeEventListener("pointerup", soltar);
        window.removeEventListener("pointercancel", soltar);
      };
      window.addEventListener("pointermove", mover);
      window.addEventListener("pointerup", soltar);
      window.addEventListener("pointercancel", soltar);
    };
  }

  function teclar(modo: "inicio" | "fim") {
    return (evento: KeyboardEvent) => {
      const sentido = evento.key === "ArrowLeft" ? -1 : evento.key === "ArrowRight" ? 1 : 0;
      if (!sentido) return;
      evento.preventDefault();
      const passo = sentido * PASSO_DO_TECLADO_S;
      aoMudar(
        modo === "inicio"
          ? moverInicio(trecho.inicio + passo, trecho.fim)
          : moverFim(trecho.fim + passo, trecho.inicio, duracao),
      );
    };
  }

  const esquerda = (trecho.inicio / duracao) * 100;
  const largura = ((trecho.fim - trecho.inicio) / duracao) * 100;

  return (
    <div className="trecho" ref={caixa} data-testid="editor-de-trecho">
      <canvas ref={tela} width={BARRAS * 3} height={ALTURA} className="trecho-onda" />
      <div
        className="trecho-janela"
        style={{ left: `${esquerda}%`, width: `${largura}%` }}
        onPointerDown={arrastar("janela")}
      >
        <span
          className="trecho-alca inicio"
          role="slider"
          tabIndex={0}
          aria-label={t("effects.editor.start")}
          aria-valuemin={0}
          aria-valuemax={duracao}
          aria-valuenow={Number(trecho.inicio.toFixed(2))}
          onPointerDown={(e) => {
            e.stopPropagation();
            arrastar("inicio")(e);
          }}
          onKeyDown={teclar("inicio")}
        />
        <span
          className="trecho-alca fim"
          role="slider"
          tabIndex={0}
          aria-label={t("effects.editor.end")}
          aria-valuemin={0}
          aria-valuemax={duracao}
          aria-valuenow={Number(trecho.fim.toFixed(2))}
          onPointerDown={(e) => {
            e.stopPropagation();
            arrastar("fim")(e);
          }}
          onKeyDown={teclar("fim")}
        />
      </div>
    </div>
  );
}
