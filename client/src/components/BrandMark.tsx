import { useEffect, useId, useState } from "react";
import { activeSeason, type Season } from "@shared/seasons.js";
import { brandMarkSvg } from "@/lib/brand/mark";

/**
 * The app symbol, drawn inline so its colors come from the active theme:
 * `--lime` for the ring/bars/V and `--canvas` for the disk, joint and outline.
 *
 * During a registered season (December by default) a decoration such as the
 * Santa hat is layered over the same mark. The date is re-checked every
 * minute, so an app left open across the season boundary updates itself.
 */
export function BrandMark({ className = "brand-mark" }: { className?: string }) {
  const id = useId();
  const [season, setSeason] = useState<Season | null>(() => activeSeason());

  useEffect(() => {
    const timer = setInterval(() => setSeason(activeSeason()), 60_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span
      className={`${className}${season ? " has-season" : ""}`}
      aria-hidden="true"
    >
      <span
        className="brand-mark-base"
        dangerouslySetInnerHTML={{
          __html: brandMarkSvg({
            id,
            accent: "var(--lime)",
            canvas: "var(--canvas)",
          }),
        }}
      />
      {season && (
        <img
          className="brand-mark-hat"
          src={`${import.meta.env.BASE_URL}${season.file}`}
          alt=""
          draggable={false}
          style={{
            left: season.overlay.left,
            top: season.overlay.top,
            width: season.overlay.width,
            transformOrigin: season.overlay.transformOrigin,
            transform: `rotate(${season.overlay.rotate}deg)`,
          }}
        />
      )}
    </span>
  );
}
