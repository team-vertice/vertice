import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ARMAZENAMENTO } from "@/config";
import { definirIdioma as definirIdiomaDaConta } from "@/lib/identidade/cliente";
import { useChamada } from "@/stores/chamada";
import { IDIOMA_PADRAO, normalizarIdioma, type Idioma } from "./idiomas";

/**
 * Effective language + exchange. Today the choice remains with the device; when there is
 * account, the runtime also writes to the profile and reapplies it at login.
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
