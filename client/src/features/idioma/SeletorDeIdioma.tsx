import { useTranslation } from "react-i18next";
import {
  IDIOMAS,
  NOMES_DOS_IDIOMAS,
  type Idioma,
} from "@/i18n/idiomas";
import { useIdioma } from "@/i18n/useIdioma";
import "./SeletorDeIdioma.css";

export function SeletorDeIdioma() {
  const { t } = useTranslation();
  const { idioma, mudarIdioma } = useIdioma();

  return (
    <label className="seletor-de-idioma">
      <span className="seletor-de-idioma__rotulo">{t("language.label")}</span>
      <select
        className="seletor-de-idioma__campo"
        value={idioma}
        aria-label={t("language.label")}
        data-testid="seletor-de-idioma"
        onChange={(evento) =>
          void mudarIdioma(evento.target.value as Idioma)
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
