// Per-user storage for sandboxed room apps.
//
// The iframe has an opaque origin and cannot touch localStorage or the
// account directly, so the parent bridge exposes get/set/remove. Values are
// scoped by server + user + app + key. Signed-in accounts also sync through
// the server (`/api/apps/storage/...`), while local/guest users stay in the
// browser storage of this device.
import { signalingChannel } from "@/lib/runtime";
import { serverHttpAddress } from "@/lib/signaling/client";
import { useCall } from "@/stores/call";

const PREFIX = "vertice-app-storage-v1";
const MAX_VALUE_BYTES = 64 * 1024;
const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const APP_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,31}$/;

function cleanKey(key: unknown): string | null {
  const value = String(key ?? "").trim();
  return KEY_PATTERN.test(value) ? value : null;
}

function cleanAppId(appId: unknown): string | null {
  const value = String(appId ?? "").trim();
  return APP_ID_PATTERN.test(value) ? value : null;
}

export function currentUserStorageScope(): string {
  const call = useCall.getState();
  let server = "";
  try {
    server = serverHttpAddress().replace(/\/+$/, "");
  } catch {
    server = "local";
  }
  let user: string;
  if (call.profile?.id) user = `account:${call.profile.id}`;
  else if (call.profile?.userName) user = `user:${call.profile.userName}`;
  else user = `guest:${call.name || call.myId || "anon"}`;
  return `${server}|${user}`;
}

export function appStorageLocalKey(
  appId: string,
  key: string,
  scope = currentUserStorageScope(),
): string {
  return [
    PREFIX,
    encodeURIComponent(scope),
    encodeURIComponent(appId),
    encodeURIComponent(key),
  ].join(":");
}

function canUseServerStorage(): boolean {
  const call = useCall.getState();
  return Boolean(
    call.mode === "server" &&
      call.profile?.id &&
      signalingChannel().token,
  );
}

function storageUrl(appId: string, key: string): string {
  return `${serverHttpAddress().replace(/\/+$/, "")}/api/apps/storage/${encodeURIComponent(appId)}/${encodeURIComponent(key)}`;
}

function authorizationHeader(): Record<string, string> {
  const token = signalingChannel().token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function readLocal(fullKey: string): unknown {
  try {
    const raw = localStorage.getItem(fullKey);
    if (raw === null) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeLocal(fullKey: string, value: unknown): boolean {
  try {
    localStorage.setItem(fullKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeLocal(fullKey: string): void {
  try {
    localStorage.removeItem(fullKey);
  } catch {
    /* storage unavailable */
  }
}

function serializedSize(value: unknown): number | null {
  try {
    const text = JSON.stringify(value);
    if (text === undefined) return null;
    return new TextEncoder().encode(text).length;
  } catch {
    return null;
  }
}

async function fetchRemote(
  appId: string,
  key: string,
  init: RequestInit,
): Promise<Response | null> {
  if (!canUseServerStorage()) return null;
  try {
    return await fetch(storageUrl(appId, key), {
      ...init,
      headers: {
        ...authorizationHeader(),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    return null;
  }
}

export async function getAppStorage(
  appId: string,
  key: string,
): Promise<unknown> {
  const app = cleanAppId(appId);
  const clean = cleanKey(key);
  if (!app || !clean) return null;
  const fullKey = appStorageLocalKey(app, clean);
  const local = readLocal(fullKey);
  if (canUseServerStorage()) {
    const response = await fetchRemote(app, clean, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (response?.ok) {
      const body = (await response.json().catch(() => null)) as
        | { value?: unknown }
        | null;
      if (body && body.value !== null && body.value !== undefined) {
        writeLocal(fullKey, body.value);
        return body.value;
      }
    }
    // Migrate a device-local value to the account storage on first read.
    if (local !== null) {
      void fetchRemote(app, clean, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: local }),
      });
    }
  }
  return local;
}

export async function setAppStorage(
  appId: string,
  key: string,
  value: unknown,
): Promise<boolean> {
  const app = cleanAppId(appId);
  const clean = cleanKey(key);
  if (!app || !clean) return false;
  const size = serializedSize(value);
  if (size === null || size > MAX_VALUE_BYTES) return false;
  const localOk = writeLocal(appStorageLocalKey(app, clean), value);
  if (canUseServerStorage()) {
    const response = await fetchRemote(app, clean, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value }),
    });
    if (response?.ok) return true;
    if (response && (response.status === 400 || response.status === 413))
      return false;
  }
  return localOk;
}

export async function removeAppStorage(
  appId: string,
  key: string,
): Promise<boolean> {
  const app = cleanAppId(appId);
  const clean = cleanKey(key);
  if (!app || !clean) return false;
  removeLocal(appStorageLocalKey(app, clean));
  if (canUseServerStorage()) {
    const response = await fetchRemote(app, clean, { method: "DELETE" });
    if (response?.ok) return true;
  }
  return true;
}

export interface AppStorageRequest {
  type: "vertice-app:storage";
  id?: unknown;
  op?: unknown;
  key?: unknown;
  value?: unknown;
}

export interface AppStorageResult {
  type: "vertice-app:storage-result";
  id: string;
  ok: boolean;
  value?: unknown;
  error?: string;
}

/** Handles one storage request coming from an app's private MessagePort. */
export async function answerStorageRequest(
  appId: string,
  request: AppStorageRequest,
): Promise<AppStorageResult> {
  const id = typeof request.id === "string" ? request.id : "";
  const op = String(request.op ?? "");
  const key = typeof request.key === "string" ? request.key : "";
  try {
    if (op === "get") {
      return { type: "vertice-app:storage-result", id, ok: true, value: await getAppStorage(appId, key) };
    }
    if (op === "set") {
      const size = serializedSize(request.value);
      if (size === null || size > MAX_VALUE_BYTES)
        return {
          type: "vertice-app:storage-result",
          id,
          ok: false,
          error: "too-large",
        };
      const ok = await setAppStorage(appId, key, request.value);
      return ok
        ? { type: "vertice-app:storage-result", id, ok: true }
        : {
            type: "vertice-app:storage-result",
            id,
            ok: false,
            error: "invalid",
          };
    }
    if (op === "remove") {
      await removeAppStorage(appId, key);
      return { type: "vertice-app:storage-result", id, ok: true };
    }
    return {
      type: "vertice-app:storage-result",
      id,
      ok: false,
      error: "unknown-operation",
    };
  } catch {
    return {
      type: "vertice-app:storage-result",
      id,
      ok: false,
      error: "storage-failed",
    };
  }
}
