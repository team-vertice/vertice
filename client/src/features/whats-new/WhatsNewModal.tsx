import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { STORAGE, VERSION } from "@/config";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import {
  fallbackWhatsNew,
  fetchWhatsNew,
  shouldAutoShowWhatsNew,
  type WhatsNewData,
  type WhatsNewEntry,
} from "./news";
import "./WhatsNewModal.css";

function NewspaperIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M4 5h13v14H4z" />
      <path d="M17 8h3v11H4" />
      <path d="M7 8.5h7M7 11.5h7M7 14.5h4.5" />
    </svg>
  );
}

function ReleaseSections({
  entry,
  compact = false,
}: {
  entry: WhatsNewEntry;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const className = compact
    ? "whats-new-modal__list is-compact"
    : "whats-new-modal__list";
  if (!entry.sections.some((section) => section.items.length > 0)) {
    return <p className="whats-new-modal__empty">{t("whatsNew.noNotes")}</p>;
  }
  return (
    <>
      {entry.sections.map((section, index) => (
        <section className="whats-new-modal__section" key={index}>
          {section.title && <h3>{section.title}</h3>}
          {section.items.length > 0 && (
            <ul className={className}>
              {section.items.map((item, itemIndex) => (
                <li key={itemIndex}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}

function formatDate(value: string, locale: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(date);
  } catch {
    return value.slice(0, 10);
  }
}

/**
 * Release notes loaded from the public releases repository. Opens automatically
 * once for each app version after an update and can be reopened from the
 * shell's newspaper button.
 */
export function WhatsNewModal() {
  const { t, i18n } = useTranslation();
  const fallback = useMemo(
    () => fallbackWhatsNew(VERSION, i18n.resolvedLanguage),
    [i18n.resolvedLanguage],
  );
  const [remote, setRemote] = useState<WhatsNewData | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const data = remote ?? fallback;
  const current = data.current;
  const open = manualOpen || (unseen && Boolean(current));

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(STORAGE.whatsNewSeen, VERSION);
    } catch {
      /* private mode: the notice may appear again next launch */
    }
    void getDesktopBridge()?.salvarPreferencias?.({
      whatsNewSeen: VERSION,
    });
    setUnseen(false);
    setManualOpen(false);
  }, []);

  useEffect(() => {
    let seen: string | null = null;
    try {
      seen = localStorage.getItem(STORAGE.whatsNewSeen);
    } catch {
      /* no storage: show once in this launch */
    }
    if (shouldAutoShowWhatsNew(VERSION, seen)) setUnseen(true);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchWhatsNew(
      VERSION,
      i18n.resolvedLanguage,
      controller.signal,
    ).then((result) => {
      if (!controller.signal.aborted && result.current) setRemote(result);
    });
    return () => controller.abort();
  }, [i18n.resolvedLanguage]);

  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge?.aoAbrirNovidades) return;
    return bridge.aoAbrirNovidades(() => setManualOpen(true));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    closeRef.current?.focus();
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, dismiss]);

  if (!open || !current) return null;

  const locale = i18n.resolvedLanguage ?? "pt";

  return createPortal(
    <div
      className="whats-new-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <section
        className="whats-new-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        data-testid="whats-new-modal"
      >
        <header className="whats-new-modal__header">
          <span className="whats-new-modal__icon">
            <NewspaperIcon />
          </span>
          <div className="whats-new-modal__heading">
            <span className="eyebrow">{t("whatsNew.eyebrow")}</span>
            <h2 id="whats-new-title">{t("whatsNew.title")}</h2>
            <span className="whats-new-modal__version">
              {t("whatsNew.version", { versao: current.version })}
            </span>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="whats-new-modal__close"
            aria-label={t("whatsNew.close")}
            title={t("whatsNew.close")}
            onClick={dismiss}
          >
            ×
          </button>
        </header>

        <div className="whats-new-modal__content">
          <ReleaseSections entry={current} />

          {data.previous.length > 0 && (
            <section className="whats-new-modal__previous">
              <h3 className="whats-new-modal__previous-title">
                {t("whatsNew.previous")}
              </h3>
              {data.previous.map((entry, index) => (
                <details
                  className="whats-new-modal__release"
                  key={entry.version}
                  open={index === 0 ? true : undefined}
                >
                  <summary>
                    <strong>{entry.version}</strong>
                    {entry.date && (
                      <span>{formatDate(entry.date, locale)}</span>
                    )}
                  </summary>
                  <div className="whats-new-modal__release-body">
                    <ReleaseSections entry={entry} compact />
                  </div>
                </details>
              ))}
            </section>
          )}
        </div>

        <footer className="whats-new-modal__footer">
          <button
            type="button"
            className="whats-new-modal__ok"
            onClick={dismiss}
          >
            {t("whatsNew.gotIt")}
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
