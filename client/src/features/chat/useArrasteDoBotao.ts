import { useRef, useState, type PointerEvent as EventoDePonteiro } from "react";
import type { LadoDoChat } from "@/stores/chat";

// Anything less is a touch with a shaking hand, not a drag.
const LIMIAR_DE_ARRASTO = 5;

type Soltura =
  | {
      fora: false;
      lado: LadoDoChat;
      /**
 * Where, along that edge, in proportion to the window.
 */
      posicao: number;
    }
  /**
 * Dropped beyond the window: the point, in screen coordinates.
 */
  | { fora: true; telaX: number; telaY: number };

/**
 * The edge closest to the point where the button was released.
 */
function bordaMaisProxima(x: number, y: number): Extract<Soltura, { fora: false }> {
  const largura = window.innerWidth;
  const altura = window.innerHeight;
  const distancias: [LadoDoChat, number][] = [
    ["esquerda", x],
    ["direita", largura - x],
    ["topo", y],
    ["baixo", altura - y],
  ];
  const [lado] = distancias.reduce((perto, atual) => (atual[1] < perto[1] ? atual : perto));
  const nasLaterais = lado === "esquerda" || lado === "direita";
  return { fora: false, lado, posicao: nasLaterais ? y / altura : x / largura };
}

/**
 * Drag a floating button across the screen. While dragging, it follows the
 * pointer; when released, he goes to the nearest ledge — any of the four.
 * Released beyond the window (the captured pointer continues to be followed outside),
 * the release says this, for callers to highlight the chat.
 * The click that the browser triggers after a drag is swallowed — releasing the
 * button cannot open the drawer.
 */
export function useArrasteDoBotao(aoSoltar: (soltura: Soltura) => void) {
  const inicio = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const engolirClique = useRef(false);
  const [posicao, setPosicao] = useState<{ left: number; top: number } | null>(null);

  function aoPressionar(evento: EventoDePonteiro<HTMLElement>) {
    if (evento.button !== 0) return;
    const caixa = evento.currentTarget.getBoundingClientRect();
    inicio.current = {
      x: evento.clientX,
      y: evento.clientY,
      dx: evento.clientX - caixa.left,
      dy: evento.clientY - caixa.top,
    };
    // Capturing keeps the drag alive even if the pointer escapes the button. THE
    // Chromium launches if the pointer is not already active; without capture, it still works.
    try {
      evento.currentTarget.setPointerCapture?.(evento.pointerId);
    } catch {
      /*
 * pointer already loose
 */
    }
  }

  function aoMover(evento: EventoDePonteiro<HTMLElement>) {
    const comeco = inicio.current;
    if (!comeco) return;
    const andou = Math.hypot(evento.clientX - comeco.x, evento.clientY - comeco.y);
    if (!posicao && andou < LIMIAR_DE_ARRASTO) return;
    setPosicao({ left: evento.clientX - comeco.dx, top: evento.clientY - comeco.dy });
  }

  function aoLevantar(evento: EventoDePonteiro<HTMLElement>) {
    const arrastou = posicao !== null;
    inicio.current = null;
    setPosicao(null);
    if (!arrastou) return;
    engolirClique.current = true;
    const { clientX: x, clientY: y } = evento;
    const fora = x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight;
    aoSoltar(fora ? { fora: true, telaX: evento.screenX, telaY: evento.screenY } : bordaMaisProxima(x, y));
  }

  /**
 * For onClick: true if this click is the end of a drag.
 */
  function foiArrasto(): boolean {
    const era = engolirClique.current;
    engolirClique.current = false;
    return era;
  }

  return {
    arrastando: posicao !== null,
    /**
 * Only during dragging: where the button is now.
 */
    posicao,
    foiArrasto,
    manipuladores: {
      onPointerDown: aoPressionar,
      onPointerMove: aoMover,
      onPointerUp: aoLevantar,
      onPointerCancel: () => {
        inicio.current = null;
        setPosicao(null);
      },
    },
  };
}
