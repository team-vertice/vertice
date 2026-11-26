import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";
import { sourceForSlot } from "@/lib/audio/sound-packs";
import { DEFAULT_PALETTE } from "@/lib/theme/presets";
import { useTheme } from "./theme";
import { useCall } from "./call";

vi.mock("@/lib/runtime", () => ({
  canalDeSinalizacao: () => ({ token: null }),
}));

const baseDraft = {
  backgroundKind: "solid" as const,
  color: "#123456",
  from: "#112233",
  to: "#223344",
  angle: 135,
  overlay: 20,
  blur: 2,
  fit: "cover" as const,
  position: "center",
  palette: DEFAULT_PALETTE,
  soundPackId: null,
  soundOverrides: {},
};

describe("theme store", () => {
  beforeEach(async () => {
    localStorage.clear();
    useCall.setState({ profile: null });
    useTheme.setState({
      ready: false,
      themes: [],
      packs: [],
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

  it("creates, applies and persists a local theme", async () => {
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Blue",
    });
    expect(theme.origin).toBe("device");
    expect(theme.sync?.state).toBe("local");
    expect(useTheme.getState().themes).toHaveLength(1);

    useTheme.getState().applyTheme(theme.id);
    expect(useTheme.getState().activeId).toBe(theme.id);
    const stored = JSON.parse(localStorage.getItem(STORAGE.themes) ?? "{}");
    expect(stored.activeId).toBe(theme.id);
    expect(stored.themes[0].name).toBe("Blue");
  });

  it("applies the theme palette to the whole app", async () => {
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Red",
      palette: {
        ...DEFAULT_PALETTE,
        accent: "#ff0000",
        canvas: "#220000",
        panel: "#330000",
        panelSoft: "#440000",
        ink: "#fff5f5",
        muted: "#ccaaaa",
        danger: "#ff3300",
        warning: "#ffcc00",
      },
    });
    useTheme.getState().applyTheme(theme.id);
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--lime")).toBe("#ff0000");
    expect(style.getPropertyValue("--canvas")).toBe("#220000");
    expect(style.getPropertyValue("--panel")).toBe("#330000");
    expect(style.getPropertyValue("--ink")).toBe("#fff5f5");
    expect(style.getPropertyValue("--on-accent")).toBe("#ffffff");
    // A dark accent gets a darker hover so the light text keeps contrast.
    expect(style.getPropertyValue("--lime-hover")).toBe("#e00000");
    // Presence uses its own semantic defaults; avatars still follow the accent.
    expect(style.getPropertyValue("--status-online")).toBe("#22c55e");
    expect(style.getPropertyValue("--status-offline")).toBe("#8e938e");
    expect(style.getPropertyValue("--avatar-a")).toBe("#ff0000");
  });

  it("uses the presence, avatar and bot colors from the palette", async () => {
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Semantic",
      palette: {
        ...DEFAULT_PALETTE,
        online: "#1122ff",
        away: "#22cc22",
        busy: "#ff2200",
        offline: "#777777",
        avatarA: "#000001",
        avatarB: "#000002",
        avatarC: "#000003",
        avatarD: "#000004",
        bot: "#123456",
      },
    });
    useTheme.getState().applyTheme(theme.id);
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--status-online")).toBe("#1122ff");
    expect(style.getPropertyValue("--status-away")).toBe("#22cc22");
    expect(style.getPropertyValue("--status-busy")).toBe("#ff2200");
    expect(style.getPropertyValue("--status-offline")).toBe("#777777");
    expect(style.getPropertyValue("--avatar-a")).toBe("#000001");
    expect(style.getPropertyValue("--avatar-b")).toBe("#000002");
    expect(style.getPropertyValue("--avatar-c")).toBe("#000003");
    expect(style.getPropertyValue("--avatar-d")).toBe("#000004");
    expect(style.getPropertyValue("--bot")).toBe("#123456");
  });

  it("uses the chat colors from the palette", async () => {
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Chat",
      palette: {
        ...DEFAULT_PALETTE,
        mention: "#010203",
        link: "#040506",
        commandPrefix: "#070809",
        commandName: "#0a0b0c",
        attachment: "#0d0e0f",
        preview: "#101112",
      },
    });
    useTheme.getState().applyTheme(theme.id);
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--mention")).toBe("#010203");
    expect(style.getPropertyValue("--on-mention")).toBe("#ffffff");
    expect(style.getPropertyValue("--link")).toBe("#040506");
    expect(style.getPropertyValue("--command-prefix")).toBe("#070809");
    expect(style.getPropertyValue("--command-name")).toBe("#0a0b0c");
    expect(style.getPropertyValue("--attachment")).toBe("#0d0e0f");
    expect(style.getPropertyValue("--preview")).toBe("#101112");
  });

  it("chooses the text color that contrasts with each surface", async () => {
    const theme = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Light and dark",
      palette: {
        ...DEFAULT_PALETTE,
        canvas: "#f4f4f4",
        panel: "#101010",
        panelSoft: "#202020",
        ink: "#ffffff",
        inkLight: "#111111",
      },
    });
    useTheme.getState().applyTheme(theme.id);
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--ink")).toBe("#111111");
    expect(style.getPropertyValue("--ink-panel")).toBe("#ffffff");
    expect(style.getPropertyValue("--ink-field")).toBe("#ffffff");
  });

  it("duplicates a preset into a local theme", async () => {
    const theme = await useTheme.getState().duplicateTheme("preset-nuuvia");
    expect(theme?.name).toBe("Nuuvia copy");
    expect(theme?.origin).toBe("device");
    expect(useTheme.getState().themes).toHaveLength(1);
  });

  it("applies a selected sound pack over the theme pack", async () => {
    const pack = await useTheme.getState().saveSoundPack({
      name: "Custom",
      slots: { join: { kind: "builtin", file: "connect.wav" } },
    });
    useTheme.getState().selectSoundPack(pack.id);
    expect(sourceForSlot("join")).toEqual({
      kind: "builtin",
      file: "connect.wav",
    });
    useTheme.getState().selectSoundPack(null);
  });

  it("keeps themes in the namespace of each account", async () => {
    await useTheme.getState().saveTheme({ ...baseDraft, name: "From guest" });
    await useTheme.getState().setOwner("user-a");
    expect(useTheme.getState().themes.map((theme) => theme.name)).toEqual([
      "From guest",
    ]);
    await useTheme.getState().saveTheme({ ...baseDraft, name: "Only A" });

    await useTheme.getState().setOwner("user-b");
    expect(useTheme.getState().themes).toHaveLength(0);
    await useTheme.getState().saveTheme({ ...baseDraft, name: "Only B" });

    await useTheme.getState().setOwner("user-a");
    expect(useTheme.getState().themes.map((theme) => theme.name).sort()).toEqual([
      "From guest",
      "Only A",
    ]);
  });

  it("keeps a separate cache for each server address", async () => {
    const response = (id: string, name: string, accent: string) => ({
      ok: true,
      json: async () => ({
        version: 1,
        forced: null,
        themes: [
          {
            id,
            name,
            origin: "server-event",
            background: { kind: "solid", color: "#001122" },
            overlay: 0,
            blur: 0,
            fit: "cover",
            position: "center",
            palette: { accent },
          },
        ],
        packs: [],
      }),
    });
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).startsWith("http://a.test")) return response("a", "A", "#aa0000");
      if (String(url).startsWith("http://b.test")) return response("b", "B", "#00bb00");
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", fetchMock);

    await useTheme.getState().loadServerThemes("http://a.test");
    useTheme.getState().applyTheme("a");
    await useTheme.getState().loadServerThemes("http://b.test");
    useTheme.getState().applyTheme("b");
    expect(document.documentElement.style.getPropertyValue("--lime")).toBe(
      "#00bb00",
    );

    // Returning to A offline uses A's own cache, never B's theme.
    fetchMock.mockRejectedValue(new Error("offline"));
    await useTheme.getState().loadServerThemes("http://a.test");
    expect(useTheme.getState().serverThemes.map((theme) => theme.id)).toEqual([
      "a",
    ]);
    expect(Object.keys(useTheme.getState().serverCache).sort()).toEqual([
      "http://a.test",
      "http://b.test",
    ]);
    vi.unstubAllGlobals();
  });

  it("keeps the local theme when the embedded server changes port", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          forced: null,
          themes: [
            {
              id: "local-blue",
              name: "Local blue",
              origin: "local-host",
              background: { kind: "solid", color: "#001122" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
              palette: { accent: "#1234ff" },
            },
          ],
          packs: [],
        }),
      })),
    );
    await useTheme.getState().loadServerThemes("http://127.0.0.1:8080");
    useTheme.getState().applyTheme("local-blue");

    // The embedded server moved to another port and is still answering: the
    // selected theme must survive the address change.
    await useTheme.getState().loadServerThemes("http://127.0.0.1:8081");
    expect(useTheme.getState().activeId).toBe("local-blue");
    expect(useTheme.getState().serverThemes.map((theme) => theme.id)).toEqual([
      "local-blue",
    ]);
    expect(document.documentElement.style.getPropertyValue("--lime")).toBe(
      "#1234ff",
    );

    // Offline on the new port: the same-host themes stay selected.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await useTheme.getState().loadServerThemes("http://127.0.0.1:8082");
    expect(useTheme.getState().activeId).toBe("local-blue");
    vi.unstubAllGlobals();
  });

  it("shares the server theme cache with every local account", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          forced: null,
          themes: [
            {
              id: "shared",
              name: "Shared",
              origin: "server-event",
              background: { kind: "solid", color: "#001122" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
              palette: { accent: "#00f0ff" },
            },
          ],
          packs: [],
        }),
      })),
    );
    await useTheme.getState().setOwner("user-a");
    await useTheme.getState().loadServerThemes("http://shared.test");
    expect(useTheme.getState().serverCache["http://shared.test"]).toBeTruthy();

    // Another account on the same computer sees the same device cache.
    await useTheme.getState().setOwner("user-b");
    expect(Object.keys(useTheme.getState().serverCache)).toContain(
      "http://shared.test",
    );

    // Even offline, the shared cache feeds the server tab for user B.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await useTheme.getState().loadServerThemes("http://shared.test");
    expect(useTheme.getState().serverThemes.map((theme) => theme.id)).toEqual([
      "shared",
    ]);
    vi.unstubAllGlobals();
  });

  it("keeps a manually selected server theme after a restart", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          forced: null,
          themes: [
            {
              id: "server-blue",
              name: "Server blue",
              origin: "server-event",
              background: { kind: "solid", color: "#001122" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
              palette: { accent: "#00f0ff", canvas: "#001122" },
            },
          ],
          packs: [],
        }),
      })),
    );
    await useTheme.getState().loadServerThemes("http://server.test");
    useTheme.getState().applyTheme("server-blue");

    // Simulate closing and opening the app: memory is empty, localStorage is not.
    useTheme.setState({
      themes: [],
      packs: [],
      serverThemes: [],
      serverPacks: [],
      serverUrl: null,
      activeId: "preset-vertice",
      forced: null,
      baselineId: null,
    });
    await useTheme.getState().load();

    expect(useTheme.getState().activeId).toBe("server-blue");
    expect(useTheme.getState().serverThemes).toHaveLength(1);
    expect(document.documentElement.style.getPropertyValue("--lime")).toBe(
      "#00f0ff",
    );
    vi.unstubAllGlobals();
  });

  it("applies a forced event theme and restores the baseline on leave", async () => {
    const local = await useTheme.getState().saveTheme({
      ...baseDraft,
      name: "Mine",
    });
    useTheme.getState().applyTheme(local.id);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          version: 1,
          forced: "winter",
          themes: [
            {
              id: "winter",
              name: "Winter",
              origin: "server-event",
              background: { kind: "solid", color: "#001122" },
              overlay: 0,
              blur: 0,
              fit: "cover",
              position: "center",
              forced: true,
            },
          ],
          packs: [],
        }),
      })),
    );

    await useTheme.getState().loadServerThemes("http://server.test");
    expect(useTheme.getState().activeId).toBe("winter");
    expect(useTheme.getState().forced?.baselineId).toBe(local.id);

    useTheme.getState().dismissForced();
    expect(useTheme.getState().activeId).toBe(local.id);
    expect(useTheme.getState().forced).toBeNull();

    await useTheme.getState().loadServerThemes("http://server.test");
    expect(useTheme.getState().activeId).toBe(local.id);

    useTheme.getState().leaveServer();
    expect(useTheme.getState().activeId).toBe(local.id);
    vi.unstubAllGlobals();
  });
});
