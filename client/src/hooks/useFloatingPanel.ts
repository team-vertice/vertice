import { useEffect, useLayoutEffect, useRef, useState } from "react";

const MARGIN = 12;

/**
 * Places a floating panel next to the button that opened it: centered on it,
 * stuck inside the window and opening upwards when there is no space below.
 *
 * Measurement is only possible after the panel exists on the screen, so it is born
 * out of sight and is placed in place in the same frame—before painting, so
 * no one sees the jump.
 *
 * `content` is any value that changes when the panel changes size (another
 * screen inside it, more items): the panel is measured and positioned again.
 *
 * With `onClose`, clicking outside the panel closes it. Clicking on the button that
 * opened it is left to the button itself: closing here and its click reopening
 * would make the panel never close for it.
 */
export function useFloatingPanel<T extends HTMLElement>(
  anchor: DOMRect | null,
  onClose?: () => void,
  content: unknown = null,
) {
  const panel = useRef<T>(null);
  const [position, setPosition] = useState<{ top: number; left: number; maxHeight?: number }>({
    top: -9999,
    left: -9999,
  });
  // The caller usually passes a new function to each render; the listener does not
  // need to be remade for this reason.
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!anchor) return;
    const onPointerDown = (event: PointerEvent) => {
      if (panel.current?.contains(event.target as Node)) return;
      const { clientX: x, clientY: y } = event;
      const insideButton =
        x >= anchor.left && x <= anchor.right && y >= anchor.top && y <= anchor.bottom;
      if (!insideButton) close.current?.();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [anchor]);

  useLayoutEffect(() => {
    const element = panel.current;
    if (!anchor || !element) return;

    const positionPanel = () => {
      const bar = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--topo-da-janela"),
      );
      const topLimit = MARGIN + (Number.isFinite(bar) ? bar : 0);
      // Height that the content wants to be, without cutting the max-height.
      const natural = element.scrollHeight + (element.offsetHeight - element.clientHeight);
      const width = element.getBoundingClientRect().width;
      const left = Math.min(
        Math.max(MARGIN, anchor.left + anchor.width / 2 - width / 2),
        window.innerWidth - width - MARGIN,
      );
      // The side with the most space: the panel never covers the button that opened it, and if
      // it doesn't fit, it scrolls inside.
      const below = window.innerHeight - anchor.bottom - 8 - MARGIN;
      const above = anchor.top - 8 - topLimit;
      const opensBelow = natural <= below || below >= above;
      const maxHeight = Math.max(120, opensBelow ? below : above);
      const height = Math.min(natural, maxHeight);
      const top = opensBelow ? anchor.bottom + 8 : anchor.top - 8 - height;
      setPosition((current) =>
        current.top === top && current.left === left && current.maxHeight === maxHeight
          ? current
          : { top, left, maxHeight },
      );
    };

    positionPanel();
    // The panel changes size after opening (another screen, waveform,
    // more items): follows it, instead of staying where it was born.
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(positionPanel);
    observer?.observe(element);
    window.addEventListener("resize", positionPanel);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", positionPanel);
    };
  }, [anchor, content]);

  return { panel, style: position };
}
