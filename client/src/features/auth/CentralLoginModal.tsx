import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  centralComplete,
  centralStart,
  clearLegacyCentralSession,
  navigateCentralWindow,
  openCentralWindow,
  waitForCentralCode,
} from "@/lib/accounts/central";
import { signInWithCentral } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import "./CentralLoginModal.css";

type Step = "intro" | "waiting" | "handle" | "loading";

/**
 * “Logar com Vértice”: the community client only opens the official window and
 * waits for a one-time code. Credentials and consent stay on the official
 * origin; the community server redeems the code with its own PKCE verifier.
 */
export function CentralLoginModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const authenticated = useCall((state) => state.authenticated);
  const authError = useCall((state) => state.authenticationError);
  const [step, setStep] = useState<Step>("intro");
  const [busy, setBusy] = useState(false);
  const [handle, setHandle] = useState("");
  const [centralName, setCentralName] = useState("");
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);

  useEffect(() => {
    if (!open) return;
    clearLegacyCentralSession();
    setError(null);
    setBusy(false);
    setStep("intro");
    setHandle("");
    setCentralName("");
    setLinkToken(null);
    useCall.setState({ authenticationError: null });
  }, [open]);

  useEffect(() => {
    if (!open) {
      popupRef.current?.close();
      popupRef.current = null;
    }
  }, [open]);

  useEffect(
    () => () => {
      popupRef.current?.close();
    },
    [],
  );

  useEffect(() => {
    if (open && authenticated) onClose();
  }, [open, authenticated, onClose]);

  useEffect(() => {
    if (!open || step !== "loading" || !authError) return;
    setError(authError);
    setBusy(false);
    setStep(linkToken ? "handle" : "intro");
  }, [open, step, authError, linkToken]);

  const close = () => {
    popupRef.current?.close();
    popupRef.current = null;
    onClose();
  };

  const begin = async () => {
    if (busy) return;
    const popup = openCentralWindow();
    popupRef.current = popup;
    if (!popup) {
      setError(t("auth.central.windowBlocked"));
      return;
    }
    setBusy(true);
    setStep("waiting");
    setError(null);
    try {
      const started = await centralStart("login", null, i18n.language);
      navigateCentralWindow(popup, started.url);
      const code = await waitForCentralCode(
        popup,
        new URL(started.url).origin,
        started.state,
      );
      popup.close();
      const result = await centralComplete(started.state, code, null);
      if (!result.token) throw new Error(t("auth.central.generic"));
      if (result.linked) {
        setStep("loading");
        useCall.setState({ authenticationError: null });
        signInWithCentral(result.token);
        return;
      }
      setLinkToken(result.token);
      setHandle(result.suggestedHandle || result.handle || "");
      setCentralName(
        result.displayName || result.suggestedHandle || result.handle || "",
      );
      setStep("handle");
      setBusy(false);
    } catch (cause) {
      popup.close();
      console.error("[central] link window failed:", cause);
      const key = String((cause as Error)?.message ?? "");
      setError(
        key === "central-window-closed"
          ? t("auth.central.windowClosed")
          : key === "central-window-expired"
            ? t("auth.central.windowExpired")
            : String((cause as Error)?.message ?? cause),
      );
      setStep("intro");
      setBusy(false);
    }
  };

  const submitHandle = (event: FormEvent) => {
    event.preventDefault();
    if (!linkToken || !handle.trim()) return;
    setStep("loading");
    setBusy(true);
    setError(null);
    useCall.setState({ authenticationError: null });
    signInWithCentral(linkToken, handle.trim().toLowerCase());
  };

  if (!open) return null;

  const title =
    step === "handle"
      ? t("auth.central.chooseHandleTitle")
      : t("auth.central.loginTitle");

  return createPortal(
    <div
      className="central-login-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) close();
      }}
    >
      <section
        className="central-login"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="central-login-modal"
      >
        <header className="central-login__head">
          <div>
            <span className="eyebrow">{t("auth.central.loginEyebrow")}</span>
            <h2>{title}</h2>
          </div>
          <button
            type="button"
            className="central-login__close"
            aria-label={t("common.close")}
            onClick={close}
          >
            ×
          </button>
        </header>

        {step === "intro" && (
          <div className="central-login__body">
            <p className="central-login__intro">
              {t("auth.central.windowIntro", { server: location.host })}
            </p>
            <ul className="central-login__scopes">
              <li>{t("auth.central.windowScopeOfficial")}</li>
              <li>{t("auth.central.windowScopePassword")}</li>
              <li>{t("auth.central.windowScopeCode")}</li>
            </ul>
            {error && (
              <p className="central-login__error" role="alert">
                {error}
              </p>
            )}
            <div className="central-login__actions">
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={close}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                data-testid="central-login-open-window"
                onClick={() => void begin()}
              >
                {t("auth.central.windowOpen")}
              </button>
            </div>
          </div>
        )}

        {step === "waiting" && (
          <div className="central-login__loading" role="status">
            <span className="spinner" aria-hidden="true" />
            <p>{t("auth.central.windowWaiting")}</p>
            <button type="button" className="link-button" onClick={close}>
              {t("common.cancel")}
            </button>
          </div>
        )}

        {step === "handle" && (
          <form
            className="central-login__body"
            onSubmit={submitHandle}
          >
            <p className="central-login__intro">
              {t("auth.central.chooseHandleIntro", {
                name: centralName || t("auth.central.loginEyebrow"),
              })}
            </p>
            <label htmlFor="central-login-handle">
              {t("auth.central.localHandle")}
            </label>
            <div className="central-login__handle">
              <span>@</span>
              <input
                id="central-login-handle"
                maxLength={20}
                autoComplete="username"
                value={handle}
                data-testid="central-login-handle"
                onChange={(event) =>
                  setHandle(
                    event.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9_.-]/g, ""),
                  )
                }
              />
            </div>
            <p className="central-login__note">
              {t("auth.central.handleHint")}
            </p>
            {error && (
              <p className="central-login__error" role="alert">
                {error}
              </p>
            )}
            <div className="central-login__actions">
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={close}
              >
                {t("common.cancel")}
              </button>
              <button
                type="submit"
                className="primary-button"
                disabled={busy || handle.trim().length < 3}
                data-testid="central-login-submit"
              >
                {busy ? t("auth.central.linking") : t("auth.central.enter")}
              </button>
            </div>
          </form>
        )}

        {step === "loading" && (
          <div className="central-login__loading" role="status">
            <span className="spinner" aria-hidden="true" />
            <p>{t("auth.central.loading")}</p>
          </div>
        )}
      </section>
    </div>,
    document.body,
  );
}
