import { serverHttpAddress } from "@/lib/signaling/client";

/**
 * The official account is never authenticated inside the community client.
 * The community server starts a PKCE request, the app opens a separate window
 * on the official provider, and the window returns a one-time code. The
 * verifier stays on the community server, so the code alone is useless.
 */
export interface CentralStart {
  url: string;
  state: string;
  expiresAt: number;
}

export interface CentralComplete {
  linked: boolean;
  token?: string;
  handle?: string | null;
  displayName?: string | null;
  suggestedHandle?: string | null;
  username?: string | null;
  subject?: string | null;
}

const DEFAULT_CENTRAL_URL = "https://vertice.devcesar.com";
const CENTRAL_WINDOW = "vertice-central-link";
const MESSAGE_TYPE = "vertice-central-link";

/**
 * Configured official account server. Runtime config wins over the build so a
 * self-hosted server can point its own client at the provider without a
 * rebuild; the temporary default keeps the current official deployment working
 * even when the server's client bundle was built without the Vite variable.
 */
export function centralUrl(): string | null {
  const runtime = (
    globalThis as typeof globalThis & {
      __VERTICE_CENTRAL_URL__?: string;
    }
  ).__VERTICE_CENTRAL_URL__;
  const configured =
    (typeof runtime === "string" && runtime.trim()) ||
    import.meta.env.VITE_CENTRAL_URL ||
    import.meta.env.VITE_OFFICIAL_PROVIDER_URL ||
    DEFAULT_CENTRAL_URL;
  if (typeof configured !== "string") return null;
  const value = configured.trim().replace(/\/$/, "");
  return value || null;
}

async function json<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      (body as { error?: string }).error ?? `HTTP ${response.status}`,
    );
  return body as T;
}

export async function centralStart(
  mode: "login" | "link",
  localToken: string | null,
  lang: string,
): Promise<CentralStart> {
  const response = await fetch(
    `${serverHttpAddress()}/api/account/central/start`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(localToken ? { Authorization: `Bearer ${localToken}` } : {}),
      },
      body: JSON.stringify({ mode, lang }),
    },
  );
  return json<CentralStart>(response);
}

export async function centralComplete(
  state: string,
  code: string,
  localToken: string | null,
): Promise<CentralComplete> {
  const response = await fetch(
    `${serverHttpAddress()}/api/account/central/complete`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(localToken ? { Authorization: `Bearer ${localToken}` } : {}),
      },
      body: JSON.stringify({ state, code }),
    },
  );
  return json<CentralComplete>(response);
}

/**
 * Opens the empty window synchronously, inside the click gesture. The caller
 * navigates it to the official URL after `centralStart` answers; opening after
 * an await is blocked by popup blockers in some browsers.
 */
export function openCentralWindow(): Window | null {
  const popup = window.open(
    "about:blank",
    CENTRAL_WINDOW,
    "popup=yes,width=480,height=720",
  );
  popup?.focus();
  return popup;
}

export function navigateCentralWindow(
  popup: Window | null,
  url: string,
): void {
  if (!popup || popup.closed) return;
  popup.location.replace(url);
  // Some window managers open the child behind the main window; bring the
  // official window forward as soon as it has a URL.
  popup.focus();
}

/**
 * Waits for the official window's postMessage. The origin is checked, the
 * state must match the request and only the code is accepted — never a
 * central access token.
 */
export function waitForCentralCode(
  popup: Window | null,
  origin: string,
  state: string,
  timeoutMs = 5 * 60_000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    let closedTimer: number | undefined;
    let timeout: number | undefined;
    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      if (closedTimer !== undefined) window.clearInterval(closedTimer);
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin) return;
      const data = event.data as {
        type?: unknown;
        code?: unknown;
        state?: unknown;
      };
      if (
        data?.type !== MESSAGE_TYPE ||
        data.state !== state ||
        typeof data.code !== "string"
      )
        return;
      cleanup();
      resolve(data.code);
    };
    window.addEventListener("message", onMessage);
    closedTimer = window.setInterval(() => {
      if (!popup || popup.closed) {
        cleanup();
        reject(new Error("central-window-closed"));
      }
    }, 500);
    timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("central-window-expired"));
    }, timeoutMs);
  });
}

/** Removes the old central refresh token stored by the previous flow. */
export function clearLegacyCentralSession(): void {
  try {
    localStorage.removeItem("vertice-central-session");
  } catch {
    /* storage unavailable */
  }
}
