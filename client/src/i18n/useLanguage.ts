import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { STORAGE } from "@/config";
import { setLanguage as definirIdiomaDaConta } from "@/lib/identity/client";
import { useCall } from "@/stores/call";
import { IDIOMA_PADRAO, normalizeLanguage, type Language } from "./languages";

/**
 * Effective language and switching. The choice is saved on the device and, when there is
 * an account, also written to the profile; the runtime reapplies it at login.
 */
export function useLanguage() {
  const { i18n } = useTranslation();
  const language = normalizeLanguage(i18n.resolvedLanguage) ?? IDIOMA_PADRAO;

  const mudarIdioma = useCallback(
    async (newItem: Language) => {
      await i18n.changeLanguage(newItem);
      localStorage.setItem(STORAGE.idioma, newItem);
      // Guest does not have an account: the choice remains only on this device.
      const { modo, perfil } = useCall.getState();
      if (modo === "servidor" && perfil?.id) definirIdiomaDaConta(newItem);
    },
    [i18n],
  );

  return { idioma: language, mudarIdioma };
}
