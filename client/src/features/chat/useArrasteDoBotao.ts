import { useRef, useState, type PointerEvent as EventoDePonteiro } from "react";
import type { LadoDoChat } from "@/stores/chat";

// Menos que isto é um toque com a mão tremendo, não um arrasto.
const LIMIAR_DE_ARRASTO = 5;

type Soltura =
  | {
      fora: false;
      lado: LadoDoChat;
      /** Onde, ao longo dessa borda, em proporção da janela. */
      posicao: number;
    }
  /** Solto além da janela: o ponto, em coordenadas da tela. */
  | { fora: true; telaX: number; telaY: number };

/** A borda mais perto do ponto em que o botão foi solto. */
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
 * Arrastar um botão flutuante pela tela. Enquanto arrasta, ele segue o
 * ponteiro; ao soltar, ele vai para a borda mais próxima — qualquer das quatro.
 * Solto além da janela (o ponteiro capturado continua sendo seguido lá fora),
 * a soltura diz isso, para quem chama destacar o chat.
 * O clique que o navegador dispara depois de um arrasto é engolido — soltar o
 * botão não pode abrir a gaveta.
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
    // Capturar mantém o arrasto vivo mesmo se o ponteiro escapar do botão. O
    // Chromium lança se o ponteiro já não está ativo; sem captura, ainda funciona.
    try {
      evento.currentTarget.setPointerCapture?.(evento.pointerId);
    } catch {
      /* ponteiro já solto */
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

  /** Para o onClick: true se este clique é o fim de um arrasto. */
  function foiArrasto(): boolean {
    const era = engolirClique.current;
    engolirClique.current = false;
    return era;
  }

  return {
    arrastando: posicao !== null,
    /** Só durante o arrasto: onde o botão está agora. */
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
