import { useEffect, useLayoutEffect, useRef, useState } from "react";

const MARGEM = 12;

/**
 * roles a floating panel next to the button that opened it: centered on it,
 * stuck inside the window and opening upwards when there is no space below.
 *
 * Measurement is only possible after the panel exists on the screen, so it is born
 * out of sight and is placed in place in the same frame—before painting, to
 * no one sees the jump.
 *
 * `conteudo` is any value that changes when the panel changes size (another
 * screen inside it, more items): the panel is measured and positioned again.
 *
 * With `aoFechar`, clicking outside the panel closes it. Clicking on the button that
 * the opened is left to the button itself: close here and its click reopen
 * would make the panel never close for him.
 */
export function usePainelFlutuante<T extends HTMLElement>(
  ancora: DOMRect | null,
  aoFechar?: () => void,
  conteudo: unknown = null,
) {
  const painel = useRef<T>(null);
  const [posicao, setPosicao] = useState<{ top: number; left: number; maxHeight?: number }>({
    top: -9999,
    left: -9999,
  });
  // The caller usually passes a new function to each render; the listener does not
  // needs to be redone for this reason.
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useEffect(() => {
    if (!ancora) return;
    const aoTocar = (evento: PointerEvent) => {
      if (painel.current?.contains(evento.target as Node)) return;
      const { clientX: x, clientY: y } = evento;
      const noBotao =
        x >= ancora.left && x <= ancora.right && y >= ancora.top && y <= ancora.bottom;
      if (!noBotao) fechar.current?.();
    };
    document.addEventListener("pointerdown", aoTocar);
    return () => document.removeEventListener("pointerdown", aoTocar);
  }, [ancora]);

  useLayoutEffect(() => {
    const elemento = painel.current;
    if (!ancora || !elemento) return;

    const posicionar = () => {
      const barra = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--topo-da-janela"),
      );
      const limiteDeCima = MARGEM + (Number.isFinite(barra) ? barra : 0);
      // Height that the content wants to be, without cutting the max-height.
      const natural = elemento.scrollHeight + (elemento.offsetHeight - elemento.clientHeight);
      const largura = elemento.getBoundingClientRect().width;
      const left = Math.min(
        Math.max(MARGEM, ancora.left + ancora.width / 2 - largura / 2),
        window.innerWidth - largura - MARGEM,
      );
      // The side with the most space: the panel never covers the button that opened it, and the
      // If it doesn't fit, it rolls inside.
      const abaixo = window.innerHeight - ancora.bottom - 8 - MARGEM;
      const acima = ancora.top - 8 - limiteDeCima;
      const emBaixo = natural <= abaixo || abaixo >= acima;
      const maxHeight = Math.max(120, emBaixo ? abaixo : acima);
      const altura = Math.min(natural, maxHeight);
      const top = emBaixo ? ancora.bottom + 8 : ancora.top - 8 - altura;
      setPosicao((atual) =>
        atual.top === top && atual.left === left && atual.maxHeight === maxHeight
          ? atual
          : { top, left, maxHeight },
      );
    };

    posicionar();
    // The panel changes size after opening (another screen, waveform,
    // more items): accompanies, instead of staying where it was born.
    const observador =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(posicionar);
    observador?.observe(elemento);
    window.addEventListener("resize", posicionar);
    return () => {
      observador?.disconnect();
      window.removeEventListener("resize", posicionar);
    };
  }, [ancora, conteudo]);

  return { painel, estilo: posicao };
}
