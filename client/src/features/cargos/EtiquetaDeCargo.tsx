import "./EtiquetaDeCargo.css";
import type { CSSProperties } from "react";
import type { CargoResumido } from "@/types/cargos";

interface Props {
  cargo?: CargoResumido | null;
  /** Versão compacta para a lista de participantes. */
  pequena?: boolean;
}

/**
 * Etiqueta do cargo mais alto. A cor é só um acento: o nome fica sempre
 * visível, então quem não distingue cor continua entendendo a hierarquia.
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
