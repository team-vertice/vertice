import { useEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  moverFim,
  moverInicio,
  moverTrecho,
  picos,
  type Snippet,
} from "@/lib/effects/audio";

interface Props {
  buffer: AudioBuffer;
  trecho: Snippet;
  aoMudar: (trecho: Snippet) => void;
}

const BARRAS = 160;
const ALTURA = 64;
const PASSO_DO_TECLADO_S = 0.1;

/**
 * Waveform with the chosen window. The two handles adjust start and end, the
 * core slides the entire window; the window never exceeds 10 s.
 */
export function EditorDeTrecho({ buffer, trecho, aoMudar }: Props) {
  const { t } = useTranslation();
  const screen = useRef<HTMLCanvasElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const duracao = buffer.duration;
  const alturas = useMemo(() => picos(buffer, BARRAS), [buffer]);

  useEffect(() => {
    const contexto = screen.current?.getContext("2d");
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
    return (event: PointerEvent) => {
      event.preventDefault();
      const largura = caixa.current?.getBoundingClientRect().width || 1;
      const x0 = event.clientX;
      const base = trecho;
      const move = (ev: globalThis.PointerEvent) => {
        const delta = ((ev.clientX - x0) / largura) * duracao;
        if (modo === "inicio") aoMudar(moverInicio(base.inicio + delta, base.fim));
        else if (modo === "fim") aoMudar(moverFim(base.fim + delta, base.inicio, duracao));
        else aoMudar(moverTrecho(base, delta, duracao));
      };
      const drop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", drop);
        window.removeEventListener("pointercancel", drop);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", drop);
      window.addEventListener("pointercancel", drop);
    };
  }

  function teclar(modo: "inicio" | "fim") {
    return (event: KeyboardEvent) => {
      const sentido = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (!sentido) return;
      event.preventDefault();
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
      <canvas ref={screen} width={BARRAS * 3} height={ALTURA} className="trecho-onda" />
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
