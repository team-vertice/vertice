import "./RoleBadge.css";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { CargoResumido } from "@/types/roles";
import { roleDisplayName } from "@/lib/roles/displayName";

interface Props {
  cargo?: CargoResumido | null;
  /** Compact version for the participant list. */
  pequena?: boolean;
}

/**
 * Highest role etiquette. The color is just an accent: the name always remains
 * visible, so those who do not distinguish color continue to understand the hierarchy.
 */
export function EtiquetaDeCargo({ cargo, pequena: small = false }: Props) {
  const { t } = useTranslation();
  if (!cargo?.nome) return null;
  const name = roleDisplayName(cargo, t);
  return (
    <span
      className={`etiqueta-cargo${small ? " etiqueta-cargo--pequena" : ""}`}
      style={{ "--cor-do-cargo": cargo.cor } as CSSProperties}
      title={name}
      data-testid="etiqueta-cargo"
    >
      {name}
    </span>
  );
}
