import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useTheme } from "@/stores/theme";
import type { EditorBridge, EditorBridgeSessionInfo } from "@/lib/desktop/bridge";
import { openThemeInVsCode, startEditorBridge } from "./bridge";

vi.mock("@/lib/runtime", () => ({
  signalingChannel: () => ({ token: null }),
}));

function idleEvents() {
  return { events: [], cursor: 0, closed: true };
}

function soundResponse(url: string) {
  const extension = url.split(".").pop()?.split(/[?#]/)[0] ?? "mp3";
  const mime =
    extension === "wav"
      ? "audio/wav"
      : extension === "ogg"
        ? "audio/ogg"
        : "audio/mpeg";
  return {
    ok: true,
    status: 200,
    blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: mime }),
  };
}

function createEditorMock(
  overrides: Partial<EditorBridge> = {},
): EditorBridge {
  return {
    info: vi.fn(async () => ({ url: "http://127.0.0.1:8096" })),
    pending: vi.fn(async () => []),
    createSession: vi.fn(
      async (
        input: Parameters<EditorBridge["createSession"]>[0],
      ): Promise<EditorBridgeSessionInfo> => ({
        id: "sess-1",
        token: "tok-1",
        initiator: "app",
        themeId: input.themeId ?? null,
      }),
    ),
    snapshot: vi.fn(async () => ({})),
    attach: vi.fn(async () => ({ attached: true })),
    postEvent: vi.fn(async () => ({ ok: true, seq: 1 })),
    events: vi.fn(async () => idleEvents()),
    close: vi.fn(async () => ({ ok: true })),
    ...overrides,
  };
}

function installEditor(editor: EditorBridge, openExternal?: () => Promise<unknown>) {
  window.vertice = {
    desktop: true,
    platform: "linux",
    shell: { openExternal: openExternal ?? vi.fn(async () => ({ ok: true })) },
    themes: { editor },
  } as never;
}

describe("VS Code editor bridge (Electron IPC)", () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("/assets/sounds/")) return soundResponse(url);
        return { ok: false, status: 404, json: async () => ({}) };
      }),
    );
    useCall.setState({ profile: null });
    useTheme.setState({
      ready: false,
      themes: [],
      packs: [],
      accountThemes: [],
      accountLinks: {},
      serverThemes: [],
      serverPacks: [],
      serverUrl: null,
      serverCache: {},
      activeId: "preset-vertice",
      selectedPackId: null,
      dismissedForced: [],
      baselineId: null,
      forced: null,
      ownerId: null,
      accountBusy: false,
      accountError: null,
    });
    await useTheme.getState().load();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.vertice;
  });

  it("creates a session through Electron IPC and opens the repository URI", async () => {
    const theme = await useTheme.getState().saveAdvancedTheme(
      { name: "VsCode", advanced: { css: ".a { color: red; }", motion: "fade" } },
      {},
    );
    const openExternal = vi.fn(async () => ({ ok: true }));
    const editor = createEditorMock();
    installEditor(editor, openExternal);
    const stop = startEditorBridge();
    try {
      const result = await openThemeInVsCode(theme.id);
      expect(result.sessionId).toBe("sess-1");
      expect(result.openUrl).toBe(
        "vscode://team-vertice.vertice-themes/open?session=sess-1&token=tok-1&server=http%3A%2F%2F127.0.0.1%3A8096",
      );
      expect(openExternal).toHaveBeenCalledWith(result.openUrl);
      expect(editor.info).toHaveBeenCalled();
      expect(editor.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          initiator: "app",
          themeId: theme.id,
          name: "VsCode",
        }),
      );
      const payload = vi.mocked(editor.createSession).mock.calls[0]![0];
      expect(payload.snapshot?.css).toBe(".a { color: red; }");
      expect(payload.snapshot?.sounds).toHaveLength(10);
    } finally {
      stop();
      delete window.vertice;
    }
  });

  it("answers extension-initiated creation requests through IPC", async () => {
    const posted: Array<{
      session: { id: string; token: string };
      payload: Record<string, unknown>;
    }> = [];
    let pendingCalls = 0;
    const editor = createEditorMock({
      pending: vi.fn(async () => {
        pendingCalls += 1;
        if (pendingCalls > 1) return [];
        return [
          {
            id: "ext-1",
            token: "tok-ext",
            initiator: "extension",
            request: { kind: "new", name: "Do VS Code" },
          } as EditorBridgeSessionInfo,
        ];
      }),
      postEvent: vi.fn(async (session, payload) => {
        posted.push({ session, payload });
        return { ok: true, seq: posted.length };
      }),
    });
    installEditor(editor);
    const stop = startEditorBridge();
    try {
      await vi.waitFor(
        () => {
          expect(
            posted.some((item) => item.payload.type === "created"),
          ).toBe(true);
        },
        { timeout: 3000 },
      );
      const created = posted.find((item) => item.payload.type === "created")!;
      expect(created.session).toMatchObject({ id: "ext-1", token: "tok-ext" });
      expect(created.payload.name).toBe("Do VS Code");
      const snapshot = created.payload.snapshot as {
        themeId: string;
        sounds: unknown[];
      };
      expect(snapshot.themeId).toBe(created.payload.themeId);
      expect(snapshot.sounds).toHaveLength(10);
      expect(
        useTheme.getState().themes.some((theme) => theme.name === "Do VS Code"),
      ).toBe(true);
      expect(editor.attach).toHaveBeenCalledWith(
        expect.objectContaining({ id: "ext-1", token: "tok-ext" }),
      );
    } finally {
      stop();
      delete window.vertice;
    }
  });

  it("handles legacy list requests from the extension", async () => {
    const posted: Array<Record<string, unknown>> = [];
    let pendingCalls = 0;
    const editor = createEditorMock({
      pending: vi.fn(async () => {
        pendingCalls += 1;
        if (pendingCalls > 1) return [];
        return [
          {
            id: "ext-list",
            token: "tok-list",
            initiator: "extension",
            request: { kind: "list" },
          } as EditorBridgeSessionInfo,
        ];
      }),
      postEvent: vi.fn(async (_session, payload) => {
        posted.push(payload);
        return { ok: true, seq: posted.length };
      }),
    });
    installEditor(editor);
    const stop = startEditorBridge();
    try {
      await vi.waitFor(
        () => {
          expect(posted.some((payload) => payload.type === "response")).toBe(
            true,
          );
        },
        { timeout: 3000 },
      );
      const response = posted.find(
        (payload) => payload.type === "response",
      ) as { requestType: string; themes: unknown[] };
      expect(response.requestType).toBe("list");
      expect(Array.isArray(response.themes)).toBe(true);
      expect(editor.close).toHaveBeenCalled();
    } finally {
      stop();
      delete window.vertice;
    }
  });

  it("shares live drafts across server views and clears them on discard", async () => {
    const theme = await useTheme.getState().saveAdvancedTheme(
      { name: "Draft", advanced: { css: ".a { color: red; }", motion: "fade" } },
      {},
    );
    const batches = [
      {
        events: [{ type: "draft", css: ".a { color: green; }" }],
        cursor: 1,
        closed: false,
      },
      {
        events: [{ type: "discard" }],
        cursor: 2,
        closed: false,
      },
      idleEvents(),
    ];
    const shared: Array<[string, string | null]> = [];
    const editor = createEditorMock({
      events: vi.fn(async () => batches.shift() ?? idleEvents()),
      sharePreview: vi.fn(async (themeId, css) => {
        shared.push([themeId, css]);
        return { ok: true };
      }),
    });
    installEditor(editor);
    const stop = startEditorBridge();
    try {
      await openThemeInVsCode(theme.id);
      await vi.waitFor(
        () => {
          expect(shared.length).toBeGreaterThanOrEqual(2);
        },
        { timeout: 3000 },
      );
      expect(shared[0]).toEqual([theme.id, ".a { color: green; }"]);
      expect(shared[1]).toEqual([theme.id, null]);
      expect(
        useTheme.getState().themes.find((item) => item.id === theme.id)
          ?.advanced?.css,
      ).toBe(".a { color: red; }");
      expect(editor.postEvent).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ type: "draft:result", ok: true }),
      );
    } finally {
      stop();
      delete window.vertice;
    }
  });

  it("explains that VS Code integration requires the desktop app", async () => {
    await expect(openThemeInVsCode("theme-1")).rejects.toThrow(
      /app desktop do Vértice/,
    );
  });
});
