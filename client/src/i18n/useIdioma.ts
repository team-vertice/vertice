import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ARMAZENAMENTO } from "@/config";
import { definirIdioma as definirIdiomaDaConta } from "@/lib/identidade/cliente";
import { useChamada } from "@/stores/chamada";
import { IDIOMA_PADRAO, normalizarIdioma, type Idioma } from "./idiomas";

/**
 * Idioma efetivo + troca. Hoje a escolha fica no dispositivo; quando houver
 * conta, o runtime também grava no perfil e reaplica no login.
 */
export function useIdioma() {
  const { i18n } = useTranslation();
  const idioma = normalizarIdioma(i18n.resolvedLanguage) ?? IDIOMA_PADRAO;

  const mudarIdioma = useCallback(
    async (novo: Idioma) => {
      await i18n.changeLanguage(novo);
      localStorage.setItem(ARMAZENAMENTO.idioma, novo);
      // Convidado não tem conta: a escolha fica só neste dispositivo.
      const { modo, perfil } = useChamada.getState();
      if (modo === "servidor" && perfil?.id) definirIdiomaDaConta(novo);
    },
    [i18n],
  );

  return { idioma, mudarIdioma };
}
