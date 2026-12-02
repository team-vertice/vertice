import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { STORAGE } from "@/config";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { setLanguage } from "@/lib/identity/client";
import { useCall } from "@/stores/call";
import { DEFAULT_LANGUAGE, normalizeLanguage, type Language } from "./languages";

/**
 * Effective language and switching. The choice is saved on the device and, when there is
 * an account, also written to the profile; the runtime reapplies it at login.
 */
export function useLanguage() {
  const { i18n } = useTranslation();
  const language = normalizeLanguage(i18n.resolvedLanguage) ?? DEFAULT_LANGUAGE;

  const changeLanguage = useCallback(
    async (selected: Language) => {
      await i18n.changeLanguage(selected);
      localStorage.setItem(STORAGE.language, selected);
      // One language for every server view, not only this origin.
      void getDesktopBridge()?.salvarPreferencias?.({ language: selected });
      // Guest does not have an account: the choice remains only on this device.
      const { mode: modo, profile: perfil } = useCall.getState();
      if (modo === "server" && perfil?.id) setLanguage(selected);
    },
    [i18n],
  );

  return { language, changeLanguage };
}
