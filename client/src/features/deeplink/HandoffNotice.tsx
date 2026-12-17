import { useTranslation } from "react-i18next";
import "./HandoffNotice.css";

/**
 * Browser-only choice after the automatic `vertice://` attempt did not take
 * focus. The app action is a real anchor: the click is the user gesture
 * browsers require to launch an external protocol.
 */
export function HandoffPrompt({
  href,
  onContinue,
}: {
  href: string;
  onContinue: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div
      className="handoff-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="handoff-choice-title"
      data-testid="handoff-prompt"
    >
      <section className="handoff-card">
        <span className="eyebrow">{t("deepLink.handoffEyebrow")}</span>
        <h2 id="handoff-choice-title">{t("deepLink.promptText")}</h2>
        <p>{t("deepLink.handoffText")}</p>
        <div className="handoff-choice__actions">
          <a
            className="handoff-card__continue"
            href={href}
            data-testid="handoff-open"
          >
            {t("deepLink.openApp")}
          </a>
          <button
            type="button"
            className="handoff-choice__browser"
            data-testid="handoff-prompt-continue"
            onClick={onContinue}
          >
            {t("deepLink.continueBrowser")}
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * Shown in the browser after a `vertice://` handoff is accepted. The page does
 * not know whether the app is installed; losing focus/visibility is the only
 * signal browsers expose, and this notice lets the person continue here if the
 * app did not actually open.
 */
export function HandoffNotice({ onContinue }: { onContinue: () => void }) {
  const { t } = useTranslation();

  return (
    <div
      className="handoff-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="handoff-title"
      data-testid="handoff-notice"
    >
      <section className="handoff-card">
        <span className="eyebrow">{t("deepLink.handoffEyebrow")}</span>
        <h2 id="handoff-title">{t("deepLink.handoffTitle")}</h2>
        <p>{t("deepLink.handoffText")}</p>
        <p className="handoff-card__hint">{t("deepLink.handoffHint")}</p>
        <button
          type="button"
          className="handoff-card__continue"
          data-testid="handoff-continue"
          onClick={onContinue}
        >
          {t("deepLink.continueBrowser")}
        </button>
      </section>
    </div>
  );
}
