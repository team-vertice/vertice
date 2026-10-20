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
 * `conteudo` é qualquer valor que muda quando o painel muda de tamanho (outra
 * tela dentro dele, mais itens): o painel é medido e posicionado de novo.
 *
 * Com `aoFechar`, um clique fora do painel o fecha. O clique sobre o botão que
 * o abriu é deixado para o próprio botão: fechar aqui e o click dele reabrir
 * faria o painel nunca fechar por ele.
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
    const elemento = painel.current;
    if (!ancora || !elemento) return;

    const posicionar = () => {
      const barra = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--topo-da-janela"),
      );
      const limiteDeCima = MARGEM + (Number.isFinite(barra) ? barra : 0);
      // Altura que o conteúdo quer ter, sem o corte do max-height.
      const natural = elemento.scrollHeight + (elemento.offsetHeight - elemento.clientHeight);
      const largura = elemento.getBoundingClientRect().width;
      const left = Math.min(
        Math.max(MARGEM, ancora.left + ancora.width / 2 - largura / 2),
        window.innerWidth - largura - MARGEM,
      );
      // O lado com mais espaço: o painel nunca cobre o botão que o abriu, e o
      // que não couber rola por dentro.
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
    // O painel muda de tamanho depois de aberto (outra tela, forma de onda,
    // mais itens): acompanha, em vez de ficar onde nasceu.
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
