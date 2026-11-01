import { useTranslation } from "react-i18next";
import {
  IDIOMAS,
  NOMES_DOS_IDIOMAS,
  type Language,
} from "@/i18n/languages";
import { useLanguage } from "@/i18n/useLanguage";
import "./LanguageSelector.css";

export function SeletorDeIdioma() {
  const { t } = useTranslation();
  const { idioma: language, mudarIdioma } = useLanguage();

  return (
    <label className="seletor-de-idioma">
      <span className="seletor-de-idioma__rotulo">{t("language.label")}</span>
      <select
        className="seletor-de-idioma__campo"
        value={language}
        aria-label={t("language.label")}
        data-testid="seletor-de-idioma"
        onChange={(event) =>
          void mudarIdioma(event.target.value as Language)
        }
      >
        {IDIOMAS.map((id) => (
          <option key={id} value={id}>
            {NOMES_DOS_IDIOMAS[id]}
          </option>
        ))}
      </select>
    </label>
  );
}
