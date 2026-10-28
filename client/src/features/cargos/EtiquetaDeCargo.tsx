import "./EtiquetaDeCargo.css";
import type { CSSProperties } from "react";
import type { CargoResumido } from "@/types/cargos";

interface Props {
  cargo?: CargoResumido | null;
  /**
 * Compact version for the participant list.
 */
  pequena?: boolean;
}

/**
 * Highest role etiquette. The color is just an accent: the name always remains
 * visible, so those who do not distinguish color continue to understand the hierarchy.
 */
export function EtiquetaDeCargo({ cargo, pequena = false }: Props) {
  if (!cargo?.nome) return null;
  return (
    <span
      className={`etiqueta-cargo${pequena ? " etiqueta-cargo--pequena" : ""}`}
      style={{ "--cor-do-cargo": cargo.cor } as CSSProperties}
      title={cargo.nome}
      data-testid="etiqueta-cargo"
    >
      {cargo.nome}
    </span>
  );
}
