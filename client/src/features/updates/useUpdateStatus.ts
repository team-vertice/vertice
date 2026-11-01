import { useEffect, useState } from "react";
import {
  getDesktopBridge,
  type UpdateStatus,
} from "@/lib/desktop/bridge";

/**
 * Live update status from the main process. Returns null when this build has
 * no updater bridge (browser, or a desktop package older than this feature).
 */
export function useUpdateStatus(): UpdateStatus | null {
  const api = getDesktopBridge()?.atualizacao;
  const [status, setStatus] = useState<UpdateStatus | null>(null);

  useEffect(() => {
    if (!api) return;
    let ativo = true;
    void api
      .status()
      .then((value) => {
        if (ativo) setStatus(value);
      })
      .catch(() => {
        /* the settings section stays with the last known status */
      });
    const parar = api.aoMudar?.((value) => {
      if (ativo) setStatus(value);
    });
    return () => {
      ativo = false;
      parar?.();
    };
  }, [api]);

  return status;
}
