import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { ChatSide } from "@/stores/chat";

// Anything less is a touch with a shaking hand, not a drag.
const DRAG_THRESHOLD = 5;

type Drop =
  | {
      outside: false;
      side: ChatSide;
      /**
 * Where, along that edge, in proportion to the window.
 */
      position: number;
    }
  /**
 * Dropped beyond the window: the point, in screen coordinates.
 */
  | { outside: true; screenX: number; screenY: number };

/**
 * The edge closest to the point where the button was released.
 */
function nearestEdge(x: number, y: number): Extract<Drop, { outside: false }> {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const distances: [ChatSide, number][] = [
    ["esquerda", x],
    ["direita", width - x],
    ["topo", y],
    ["baixo", height - y],
  ];
  const [side] = distances.reduce((closest, current) => (current[1] < closest[1] ? current : closest));
  const onSides = side === "esquerda" || side === "direita";
  return { outside: false, side, position: onSides ? y / height : x / width };
}

/**
 * Drag a floating button across the screen. While dragging, it follows the
 * pointer; when released, it goes to the nearest edge — any of the four.
 * Released beyond the window (the captured pointer continues to be followed outside),
 * the drop says so, for callers to detach the chat.
 * The click that the browser triggers after a drag is swallowed — releasing the
 * button cannot open the drawer.
 */
export function useButtonDrag(onDrop: (drop: Drop) => void) {
  const start = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const swallowClick = useRef(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    start.current = {
      x: event.clientX,
      y: event.clientY,
      dx: event.clientX - box.left,
      dy: event.clientY - box.top,
    };
    // Capturing keeps the drag alive even if the pointer escapes the button. Chromium
    // throws if the pointer is not already active; without capture, it still works.
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      /*
 * pointer already loose
 */
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    const startPoint = start.current;
    if (!startPoint) return;
    const moved = Math.hypot(event.clientX - startPoint.x, event.clientY - startPoint.y);
    if (!position && moved < DRAG_THRESHOLD) return;
    setPosition({ left: event.clientX - startPoint.dx, top: event.clientY - startPoint.dy });
  }

  function onPointerUp(event: ReactPointerEvent<HTMLElement>) {
    const dragged = position !== null;
    start.current = null;
    setPosition(null);
    if (!dragged) return;
    swallowClick.current = true;
    const { clientX: x, clientY: y } = event;
    const outside = x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight;
    onDrop(outside ? { outside: true, screenX: event.screenX, screenY: event.screenY } : nearestEdge(x, y));
  }

  /**
 * For onClick: true if this click is the end of a drag.
 */
  function wasDrag(): boolean {
    const previous = swallowClick.current;
    swallowClick.current = false;
    return previous;
  }

  return {
    dragging: position !== null,
    /**
 * Only during dragging: where the button is now.
 */
    position,
    wasDrag,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: () => {
        start.current = null;
        setPosition(null);
      },
    },
  };
}
