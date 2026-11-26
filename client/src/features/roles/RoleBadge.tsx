import "./RoleBadge.css";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { RoleSummary } from "@/types/roles";
import { roleDisplayName } from "@/lib/roles/displayName";

interface Props {
  role?: RoleSummary | null;
  /** Compact version for the participant list. */
  small?: boolean;
}

/**
 * Highest role badge. The color is just an accent: the name always remains
 * visible, so those who do not distinguish color continue to understand the hierarchy.
 */
export function RoleBadge({ role, small = false }: Props) {
  const { t } = useTranslation();
  if (!role?.name) return null;
  const name = roleDisplayName(role, t);
  return (
    <span
      className={`etiqueta-cargo${small ? " etiqueta-cargo--pequena" : ""}`}
      style={{ "--cor-do-cargo": role.color } as CSSProperties}
      title={name}
      data-testid="etiqueta-cargo"
    >
      {name}
    </span>
  );
}
