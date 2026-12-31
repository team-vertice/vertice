// Loads the read-only official catalog (official server + official community)
// into the apps store. The local server proxies the official provider using
// the VERTICE_OFFICIAL_* envs, so the client uses its own origin.
import { fetchOfficialAppCatalog } from "./client";
import { useApps } from "@/stores/apps";

export async function loadOfficialApps(force = false): Promise<boolean> {
  const current = useApps.getState();
  if (!force && (current.officialStatus === "loading" || current.officialStatus === "ready"))
    return current.officialStatus === "ready";
  current.setOfficialStatus("loading");
  try {
    const data = await fetchOfficialAppCatalog(force);
    useApps
      .getState()
      .setOfficialCatalog(data.server, data.community, data.revision);
    return true;
  } catch (error) {
    useApps
      .getState()
      .setOfficialStatus(
        "error",
        error instanceof Error ? error.message : String(error),
      );
    return false;
  }
}
