import type { Profile } from "@/types/roles";

/**
 * The Owner always edits the home screen, regardless of roles or the current
 * permission list. Administrators pass through the permission expansion; the
 * dedicated permission lets any other role be granted access.
 */
export function canEditHomeScreen(
  profile: Pick<Profile, "owner" | "permissions" | "guest"> | null | undefined,
  { local = false }: { local?: boolean } = {},
): boolean {
  if (!profile) return false;
  // In server mode a guest never edits, even when connected from the server
  // machine: there is no account/token to authorize the write. In local mode
  // the host-machine guest is the owner (there are no accounts at all).
  if (profile.guest && !local) return false;
  if (profile.owner) return true;
  return Boolean(
    profile.permissions?.includes("gerenciar_tela_inicial") ||
      profile.permissions?.includes("administrador"),
  );
}
