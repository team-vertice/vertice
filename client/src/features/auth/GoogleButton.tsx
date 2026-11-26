import "./GoogleButton.css";
// Login with Google (Google Identity Services). The script is only loaded when the
// person asks; without a network or blocked, the button warns and the password remains valid.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { newNonce } from "@/lib/accounts/session";
import { signInWithGoogle, requestGoogleChallenge } from "@/lib/runtime";

interface ContaGoogle {
  accounts?: {
    id?: {
      initialize: (config: {
        client_id: string;
        nonce: string;
        callback: (resposta: { credential?: string }) => void;
      }) => void;
      renderButton: (
        alvo: HTMLElement,
        opcoes: Record<string, unknown>,
      ) => void;
    };
  };
}

declare global {
  interface Window {
    google?: ContaGoogle;
  }
}

let carregamento: Promise<void> | null = null;

function carregarGis(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  carregamento ??= new Promise((ok, failure) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => ok();
    script.onerror = () => {
      // A network failure cannot poison the next attempt.
      carregamento = null;
      failure(new Error("Google Identity Services unavailable"));
    };
    document.head.appendChild(script);
  });
  return carregamento;
}

interface Props {
  clientId: string;
  lembrar: boolean;
}

export function BotaoDoGoogle({ clientId, lembrar }: Props) {
  const { t } = useTranslation();
  const alvo = useRef<HTMLDivElement>(null);
  const [failure, setErro] = useState<
    "noCredential" | "unavailable" | null
  >(null);
  const lembrarRef = useRef(lembrar);
  lembrarRef.current = lembrar;

  useEffect(() => {
    let cancelado = false;
    carregarGis()
      .then(() => {
        if (cancelado || !alvo.current) return;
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
              signInWithGoogle(credential, nonce, lembrarRef.current);
            else setErro("noCredential");
          },
        });
        id.renderButton(alvo.current, {
          theme: "outline",
          size: "large",
          shape: "rectangular",
          text: "continue_with",
          width: 320,
        });
      })
      .catch(() => setErro("unavailable"));
    return () => {
      cancelado = true;
    };
  }, [clientId]);

  return (
    <div className="google-login">
      <div ref={alvo} data-testid="google-button" />
      {failure && (
        <p className="modal-hint" role="alert" data-testid="google-erro">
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
