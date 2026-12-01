import { useTranslation } from "react-i18next";
import {
  LANGUAGES,
  LANGUAGE_NAMES,
  type Language,
} from "@/i18n/languages";
import { useLanguage } from "@/i18n/useLanguage";
import "./LanguageSelector.css";

export function LanguageSelector() {
  const { t } = useTranslation();
  const { language, changeLanguage } = useLanguage();

  return (
    <label className="language-selector">
      <span className="language-selector__label">{t("language.label")}</span>
      <select
        className="language-selector__field"
        value={language}
        aria-label={t("language.label")}
        data-testid="language-selector"
        onChange={(event) =>
          void changeLanguage(event.target.value as Language)
        }
      >
        {LANGUAGES.map((id) => (
          <option key={id} value={id}>
            {LANGUAGE_NAMES[id]}
          </option>
        ))}
      </select>
    </label>
  );
}
