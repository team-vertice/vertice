import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ARMAZENAMENTO } from "@/config";
import { definirIdioma as definirIdiomaDaConta } from "@/lib/identity/client";
import { useChamada } from "@/stores/call";
import { IDIOMA_PADRAO, normalizarIdioma, type Idioma } from "./languages";

/**
 * Effective language and switching. The choice is saved on the device and, when there is
 * an account, also written to the profile; the runtime reapplies it at login.
 */
export function useIdioma() {
  const { i18n } = useTranslation();
  const language = normalizarIdioma(i18n.resolvedLanguage) ?? IDIOMA_PADRAO;

  const mudarIdioma = useCallback(
    async (newItem: Idioma) => {
      await i18n.changeLanguage(newItem);
      localStorage.setItem(ARMAZENAMENTO.idioma, newItem);
      // Guest does not have an account: the choice remains only on this device.
      const { modo, perfil } = useChamada.getState();
      if (modo === "servidor" && perfil?.id) definirIdiomaDaConta(newItem);
    },
    [i18n],
  );

  return { idioma: language, mudarIdioma };
}
