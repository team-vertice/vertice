import { useEffect, useLayoutEffect, useRef, useState } from "react";

const MARGEM = 12;

/**
 * Posiciona um painel flutuante junto do botão que o abriu: centralizado nele,
 * preso dentro da janela e abrindo para cima quando não há espaço embaixo.
 *
 * A medição só é possível depois que o painel existe na tela, então ele nasce
 * fora de vista e é colocado no lugar no mesmo quadro — antes de pintar, para
 * ninguém ver o salto.
 *
 * Com `aoFechar`, um clique fora do painel o fecha. O clique sobre o botão que
 * o abriu é deixado para o próprio botão: fechar aqui e o click dele reabrir
 * faria o painel nunca fechar por ele.
 */
export function usePainelFlutuante<T extends HTMLElement>(
  ancora: DOMRect | null,
  aoFechar?: () => void,
) {
  const painel = useRef<T>(null);
  const [posicao, setPosicao] = useState({ top: -9999, left: -9999 });
  // Quem chama costuma passar uma função nova a cada render; o ouvinte não
  // precisa ser refeito por isso.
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
    if (!ancora || !painel.current) return;
    const caixa = painel.current.getBoundingClientRect();
    const left = Math.min(
      Math.max(MARGEM, ancora.left + ancora.width / 2 - caixa.width / 2),
      window.innerWidth - caixa.width - MARGEM,
    );
    const abaixo = ancora.bottom + 8;
    const top =
      abaixo + caixa.height + MARGEM > window.innerHeight
        ? Math.max(MARGEM, ancora.top - caixa.height - 8)
        : abaixo;
    setPosicao({ top, left });
  }, [ancora]);

  return { painel, estilo: { top: posicao.top, left: posicao.left } };
}
