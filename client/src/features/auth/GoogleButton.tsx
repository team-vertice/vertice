import "./GoogleButton.css";
// Login with Google (Google Identity Services). The script is only loaded when the
// person asks; without a network or blocked, the button warns and the password remains valid.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { newNonce } from "@/lib/accounts/session";
import { signInWithGoogle, requestGoogleChallenge } from "@/lib/runtime";

interface GoogleAccounts {
  accounts?: {
    id?: {
      initialize: (config: {
        client_id: string;
        nonce: string;
        callback: (response: { credential?: string }) => void;
      }) => void;
      renderButton: (
        target: HTMLElement,
        options: Record<string, unknown>,
      ) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleAccounts;
  }
}

let loading: Promise<void> | null = null;

function loadGis(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      // A network failure cannot poison the next attempt.
      loading = null;
      reject(new Error("Google Identity Services unavailable"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

interface Props {
  clientId: string;
  remember: boolean;
}

export function GoogleButton({ clientId, remember }: Props) {
  const { t } = useTranslation();
  const target = useRef<HTMLDivElement>(null);
  const [failure, setFailure] = useState<
    "noCredential" | "unavailable" | null
  >(null);
  const rememberRef = useRef(remember);
  rememberRef.current = remember;

  useEffect(() => {
    let cancelled = false;
    loadGis()
      .then(() => {
        if (cancelled || !target.current) return;
        const id = window.google?.accounts?.id;
        if (!id) throw new Error("Google Identity Services unavailable");

        // The nonce is generated here and registered on the server before the click; the
        // Google token comes back with it and the server checks the pair.
        const nonce = newNonce();
        requestGoogleChallenge(nonce);
        id.initialize({
          client_id: clientId,
          nonce,
          callback: ({ credential }) => {
            if (credential)
              signInWithGoogle(credential, nonce, rememberRef.current);
            else setFailure("noCredential");
          },
        });
        id.renderButton(target.current, {
          theme: "outline",
          size: "large",
          shape: "rectangular",
          text: "continue_with",
          width: 320,
        });
      })
      .catch(() => setFailure("unavailable"));
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  return (
    <div className="google-login">
      <div ref={target} data-testid="google-button" />
      {failure && (
        <p className="modal-hint" role="alert" data-testid="google-error">
          {t(
            failure === "noCredential"
              ? "google.noCredential"
              : "google.unavailable",
          )}
        </p>
      )}
    </div>
  );
}
