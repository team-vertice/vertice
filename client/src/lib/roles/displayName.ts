import type { TFunction } from "i18next";
import type { CargoResumido } from "@/types/roles";

const SYSTEM_ROLE_KEYS = {
  administrador: "roles.system.administrador",
  moderador: "roles.system.moderador",
  membro: "roles.system.membro",
} as const;

type SystemRoleId = keyof typeof SYSTEM_ROLE_KEYS;

function isSystemRoleId(id: string | undefined): id is SystemRoleId {
  return Boolean(id && id in SYSTEM_ROLE_KEYS);
}

/**
 * Role name for display. The Owner and the starter roles have localized names;
 * custom roles keep the name the server stored, exactly as written by people.
 */
export function roleDisplayName(
  role: Pick<CargoResumido, "nome" | "id" | "sistema" | "dono">,
  t: TFunction,
): string {
  if (role.dono) return t("roles.owner");
  if (role.sistema && isSystemRoleId(role.id)) return t(SYSTEM_ROLE_KEYS[role.id]);
  return role.nome;
}
