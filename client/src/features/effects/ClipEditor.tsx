import { useEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  moveEnd,
  moveStart,
  moveClip,
  peaks,
  type Snippet,
} from "@/lib/effects/audio";

interface Props {
  buffer: AudioBuffer;
  clip: Snippet;
  onChange: (clip: Snippet) => void;
}

const BARS = 160;
const HEIGHT = 64;
const KEYBOARD_STEP_S = 0.1;

/**
 * Waveform with the chosen window. The two handles adjust start and end, the
 * core slides the entire window; the window never exceeds 10 s.
 */
export function ClipEditor({ buffer, clip, onChange }: Props) {
  const { t } = useTranslation();
  const screen = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const duration = buffer.duration;
  const heights = useMemo(() => peaks(buffer, BARS), [buffer]);

  useEffect(() => {
    const context = screen.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, BARS * 3, HEIGHT);
    heights.forEach((height, i) => {
      const inside = (i + 0.5) / BARS >= clip.start / duration && (i + 0.5) / BARS <= clip.end / duration;
      context.fillStyle = inside ? "rgba(199, 242, 119, 0.95)" : "rgba(142, 147, 142, 0.45)";
      const h = Math.max(2, height * (HEIGHT - 6));
      context.fillRect(i * 3, (HEIGHT - h) / 2, 2, h);
    });
  }, [heights, clip, duration]);

  function drag(mode: "start" | "end" | "window") {
    return (event: PointerEvent) => {
      event.preventDefault();
      const width = box.current?.getBoundingClientRect().width || 1;
      const startX = event.clientX;
      const base = clip;
      const move = (ev: globalThis.PointerEvent) => {
        const delta = ((ev.clientX - startX) / width) * duration;
        if (mode === "start") onChange(moveStart(base.start + delta, base.end));
        else if (mode === "end") onChange(moveEnd(base.end + delta, base.start, duration));
        else onChange(moveClip(base, delta, duration));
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

  function handleKey(mode: "start" | "end") {
    return (event: KeyboardEvent) => {
      const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (!direction) return;
      event.preventDefault();
      const step = direction * KEYBOARD_STEP_S;
      onChange(
        mode === "start"
          ? moveStart(clip.start + step, clip.end)
          : moveEnd(clip.end + step, clip.start, duration),
      );
    };
  }

  const left = (clip.start / duration) * 100;
  const width = ((clip.end - clip.start) / duration) * 100;

  return (
    <div className="trecho" ref={box} data-testid="clip-editor">
      <canvas ref={screen} width={BARS * 3} height={HEIGHT} className="trecho-onda" />
      <div
        className="trecho-janela"
        style={{ left: `${left}%`, width: `${width}%` }}
        onPointerDown={drag("window")}
      >
        <span
          className="trecho-alca inicio"
          role="slider"
          tabIndex={0}
          aria-label={t("effects.editor.start")}
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={Number(clip.start.toFixed(2))}
          onPointerDown={(e) => {
            e.stopPropagation();
            drag("start")(e);
          }}
          onKeyDown={handleKey("start")}
        />
        <span
          className="trecho-alca fim"
          role="slider"
          tabIndex={0}
          aria-label={t("effects.editor.end")}
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={Number(clip.end.toFixed(2))}
          onPointerDown={(e) => {
            e.stopPropagation();
            drag("end")(e);
          }}
          onKeyDown={handleKey("end")}
        />
      </div>
    </div>
  );
}
