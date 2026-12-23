// Bridge between the Vértice app and the VS Code extension. On desktop the
// Electron main process owns the sessions (IPC here, loopback HTTP for the
// extension); local theme editing no longer depends on the Vértice server.
import { getDesktopBridge } from "@/lib/desktop/bridge";
import type {
  EditorBridge,
  EditorBridgeSessionInfo,
} from "@/lib/desktop/bridge";
import { useTheme } from "@/stores/theme";
import type {
  EditorApplyResult,
  EditorCreateRequest,
  EditorThemePayload,
  EditorThemeSnapshot,
  Theme,
} from "@/types/theme";

type BridgeSessionInfo = EditorBridgeSessionInfo;

interface AppSessionState {
  id: string;
  token: string;
  themeId: string;
  baseTheme: Theme;
  cursor: number;
  closed: boolean;
}

interface BridgeRuntime {
  generation: number;
  sessions: Map<string, AppSessionState>;
}

let runtime: BridgeRuntime | null = null;
let started = false;
const handledPending = new Set<string>();

function editorBridge(): EditorBridge | null {
  return getDesktopBridge()?.themes?.editor ?? null;
}

function cloneTheme(theme: Theme): Theme {
  return JSON.parse(JSON.stringify(theme)) as Theme;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createSession(input: {
  initiator: "app";
  themeId: string;
  name?: string;
  snapshot: EditorThemeSnapshot;
}): Promise<BridgeSessionInfo> {
  const editor = editorBridge();
  if (!editor) throw new Error("Ponte local de temas indisponível.");
  return editor.createSession(input);
}

async function postEvent(
  session: { id: string; token: string },
  payload: Record<string, unknown>,
): Promise<void> {
  const editor = editorBridge();
  if (!editor) return;
  try {
    await editor.postEvent(session, payload);
  } catch {
    /* the session may have been closed by the extension */
  }
}

function registerSession(
  info: { id: string; token: string },
  themeId: string,
  theme: Theme,
): AppSessionState {
  const state: AppSessionState = {
    id: info.id,
    token: info.token,
    themeId,
    baseTheme: cloneTheme(theme),
    cursor: 0,
    closed: false,
  };
  runtime?.sessions.set(info.id, state);
  void pollSession(state);
  return state;
}

async function handleAppEvent(
  state: AppSessionState,
  event: Record<string, unknown>,
): Promise<void> {
  const type = String(event.type ?? "");
  const store = useTheme.getState();
  if (type === "draft") {
    const css = String(event.css ?? "");
    const result = store.previewEditorCss(state.themeId, css);
    if (result.ok) {
      const editor = editorBridge();
      if (editor?.sharePreview) {
        void editor.sharePreview(state.themeId, css).catch(() => undefined);
      }
    }
    await postEvent(state, {
      type: "draft:result",
      requestId: event.requestId,
      ...result,
    });
    return;
  }
  if (type === "stage") {
    const payload: EditorThemePayload = {
      css: String(event.css ?? ""),
      images: Array.isArray(event.images)
        ? (event.images as EditorThemePayload["images"])
        : [],
      sounds: Array.isArray(event.sounds)
        ? (event.sounds as EditorThemePayload["sounds"])
        : [],
      ...(typeof event.revision === "number"
        ? { revision: event.revision }
        : {}),
    };
    const result = await store.stageEditorTheme(state.themeId, payload);
    await postEvent(state, {
      type: "stage:result",
      requestId: event.requestId,
      ...result,
    });
    return;
  }
  if (type === "commit") {
    const payload: EditorThemePayload = {
      css: String(event.css ?? ""),
      images: Array.isArray(event.images)
        ? (event.images as EditorThemePayload["images"])
        : [],
      sounds: Array.isArray(event.sounds)
        ? (event.sounds as EditorThemePayload["sounds"])
        : [],
      ...(typeof event.revision === "number"
        ? { revision: event.revision }
        : {}),
    };
    const result = await store.commitEditorTheme(state.themeId, payload);
    if (result.ok) {
      const committed = useTheme
        .getState()
        .themes.find((theme) => theme.id === state.themeId);
      if (committed) state.baseTheme = cloneTheme(committed);
    }
    await postEvent(state, {
      type: "commit:result",
      requestId: event.requestId,
      ...result,
    });
    return;
  }
  if (type === "rename") {
    try {
      const theme = await useTheme
        .getState()
        .renameTheme(state.themeId, String(event.name ?? ""));
      state.baseTheme = cloneTheme(theme);
      await postEvent(state, {
        type: "rename:result",
        requestId: event.requestId,
        ok: true,
        themeId: state.themeId,
        name: theme.name,
      });
    } catch (error) {
      await postEvent(state, {
        type: "rename:result",
        requestId: event.requestId,
        ok: false,
        error: String((error as Error)?.message ?? error),
      });
    }
    return;
  }
  if (type === "delete") {
    try {
      await useTheme.getState().deleteTheme(state.themeId);
      await postEvent(state, {
        type: "delete:result",
        requestId: event.requestId,
        ok: true,
        themeId: state.themeId,
      });
      state.closed = true;
    } catch (error) {
      await postEvent(state, {
        type: "delete:result",
        requestId: event.requestId,
        ok: false,
        error: String((error as Error)?.message ?? error),
      });
    }
    return;
  }
  if (type === "discard") {
    await store.restoreEditorTheme(state.baseTheme);
    const editor = editorBridge();
    if (editor?.sharePreview) {
      void editor.sharePreview(state.themeId, null).catch(() => undefined);
    }
    await postEvent(state, {
      type: "discard:result",
      requestId: event.requestId,
      ok: true,
    });
    return;
  }
  if (type === "attached") {
    await postEvent(state, {
      type: "attached:result",
      requestId: event.requestId,
      ok: true,
    });
  }
}

async function pollSession(state: AppSessionState): Promise<void> {
  const editor = editorBridge();
  if (!editor) {
    state.closed = true;
    return;
  }
  while (
    started &&
    runtime &&
    !state.closed &&
    runtime.sessions.has(state.id)
  ) {
    const generation = runtime.generation;
    try {
      const body = await editor.events(state, {
        since: state.cursor,
        waitMs: 20000,
      });
      if (!started || !runtime || runtime.generation !== generation) break;
      const events = Array.isArray(body.events) ? body.events : [];
      for (const event of events) await handleAppEvent(state, event);
      if (typeof body.cursor === "number" && body.cursor > state.cursor)
        state.cursor = body.cursor;
      if (body.closed) {
        state.closed = true;
        break;
      }
    } catch {
      if (!started || !runtime || runtime.generation !== generation) break;
      await sleep(700);
    }
  }
  runtime?.sessions.delete(state.id);
}

async function handlePendingSession(
  item: BridgeSessionInfo,
): Promise<void> {
  const editor = editorBridge();
  if (!runtime || !editor) return;
  try {
    try {
      await editor.attach(item);
    } catch {
      return;
    }
    const request = (item.request ?? {}) as Record<string, unknown>;
    if (request.kind === "open") {
      const themeId = String(request.themeId ?? "");
      const store = useTheme.getState();
      const theme = store.themes.find((item) => item.id === themeId);
      if (!theme) {
        await postEvent(item, {
          type: "error",
          code: "theme-not-found",
          error: "Tema não encontrado na biblioteca local do Vértice.",
        });
        await editor.close(item).catch(() => undefined);
        return;
      }
      try {
        const snapshot = await store.buildEditorSnapshot(themeId);
        if (!snapshot) throw new Error("Não foi possível preparar o tema.");
        registerSession(item, themeId, theme);
        await postEvent(item, {
          type: "created",
          themeId,
          name: theme.name,
          snapshot,
        });
      } catch (error) {
        const message = String((error as Error)?.message ?? error);
        await postEvent(item, {
          type: "error",
          code: message,
          error: message,
        });
        await editor.close(item).catch(() => undefined);
      }
      return;
    }
    if (request.kind === "delete" || request.kind === "rename") {
      try {
        if (request.kind === "delete") {
          await useTheme.getState().deleteTheme(String(request.themeId ?? ""));
          await postEvent(item, {
            type: "response",
            requestType: "delete",
            ok: true,
            themeId: String(request.themeId ?? ""),
          });
        } else {
          const theme = await useTheme
            .getState()
            .renameTheme(
              String(request.themeId ?? ""),
              String(request.name ?? ""),
            );
          await postEvent(item, {
            type: "response",
            requestType: "rename",
            ok: true,
            themeId: theme.id,
            name: theme.name,
          });
        }
      } catch (error) {
        await postEvent(item, {
          type: "response",
          requestType: request.kind,
          ok: false,
          error: String((error as Error)?.message ?? error),
        });
      }
      await editor.close(item).catch(() => undefined);
      return;
    }
    if (request.kind === "list") {
      const themes = useTheme.getState().themes.map((theme) => ({
        id: theme.id,
        name: theme.name,
      }));
      await postEvent(item, {
        type: "response",
        requestType: "list",
        themes,
      });
      await editor.close(item).catch(() => undefined);
      return;
    }
    const createRequest = request as unknown as EditorCreateRequest;
    if (!["new", "predefined", "duplicate"].includes(String(request.kind))) {
      await postEvent(item, {
        type: "error",
        code: "unknown-request",
        error: "Pedido desconhecido.",
      });
      return;
    }
    try {
      const theme = await useTheme.getState().createEditorTheme(createRequest);
      const snapshot = await useTheme
        .getState()
        .buildEditorSnapshot(theme.id);
      if (!snapshot) throw new Error("Tema criado sem snapshot.");
      registerSession(item, theme.id, theme);
      await postEvent(item, {
        type: "created",
        themeId: theme.id,
        name: theme.name,
        snapshot,
      });
    } catch (error) {
      const message = String((error as Error)?.message ?? error);
      await postEvent(item, {
        type: "error",
        code: message,
        error: message,
      });
    }
  } catch {
    /* session may have been closed */
  }
}

async function pendingLoop(generation: number): Promise<void> {
  const editor = editorBridge();
  if (!editor) return;
  while (started && runtime && runtime.generation === generation) {
    let changed = false;
    try {
      // Electron main keeps the wait open and resolves as soon as the VS Code
      // extension creates a session, even when the window is in background.
      const sessions = await editor.pending(20000);
      for (const item of sessions ?? []) {
        changed = true;
        if (handledPending.has(item.id)) continue;
        handledPending.add(item.id);
        void handlePendingSession(item);
      }
    } catch {
      /* bridge unavailable or app window closing */
    }
    if (!started || !runtime || runtime.generation !== generation) break;
    await sleep(changed ? 250 : 150);
  }
}

export function startEditorBridge(): () => void {
  if (!editorBridge()) return () => {};
  const existing = runtime;
  if (existing && started) return () => stopEditorBridge(existing);
  const next: BridgeRuntime = {
    generation: (existing?.generation ?? 0) + 1,
    sessions: new Map(),
  };
  runtime = next;
  started = true;
  void pendingLoop(next.generation);
  return () => stopEditorBridge(next);
}

function stopEditorBridge(target: BridgeRuntime): void {
  if (!runtime || runtime !== target || !started) return;
  started = false;
  runtime.generation += 1;
  runtime.sessions.clear();
  handledPending.clear();
}

async function launchVsCode(uri: string): Promise<void> {
  const bridge = getDesktopBridge();
  if (bridge?.shell?.openExternal) {
    try {
      const result = (await bridge.shell.openExternal(uri)) as
        | { ok?: boolean; error?: string }
        | void;
      if (result && (result.ok === false || result.error))
        throw new Error(result.error || "Não foi possível abrir o VS Code.");
      return;
    } catch (error) {
      // In the desktop app a blocked navigation would fail silently; surface
      // the IPC error instead so the notice can explain what happened.
      throw error instanceof Error
        ? error
        : new Error(String(error ?? "Não foi possível abrir o VS Code."));
    }
  }
  if (typeof document !== "undefined") {
    const anchor = document.createElement("a");
    anchor.href = uri;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    return;
  }
  if (typeof window !== "undefined") window.open(uri, "_blank");
}

export interface OpenInVsCodeResult {
  sessionId: string;
  openUrl: string;
}

/** Creates a bridge session and asks VS Code to open the themes repository. */
export async function openThemeInVsCode(
  themeId: string,
): Promise<OpenInVsCodeResult> {
  const editor = editorBridge();
  if (!editor)
    throw new Error(
      "A integração com o VS Code está disponível no app desktop do Vértice.",
    );
  const info = await editor.info();
  const serverUrl = String(info?.url ?? "").replace(/\/$/, "");
  if (!serverUrl)
    throw new Error("A ponte local de temas do Electron não está disponível.");
  if (!started) startEditorBridge();
  const store = useTheme.getState();
  const theme = store.themes.find((item) => item.id === themeId);
  if (!theme) throw new Error("Tema não encontrado.");
  const snapshot = await store.buildEditorSnapshot(themeId);
  if (!snapshot) throw new Error("Não foi possível preparar o tema.");
  const session = await createSession({
    initiator: "app",
    themeId,
    name: snapshot.name,
    snapshot,
  });
  registerSession(session, themeId, theme);
  const server = encodeURIComponent(serverUrl);
  const openUrl = `vscode://team-vertice.vertice-themes/open?session=${encodeURIComponent(session.id)}&token=${encodeURIComponent(session.token)}&server=${server}`;
  await launchVsCode(openUrl);
  return { sessionId: session.id, openUrl };
}

export type { EditorApplyResult };
