import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PALETTE } from "@/lib/theme/presets";
import { useCall } from "@/stores/call";
import { useTheme } from "@/stores/theme";
import { ThemeStore } from "./ThemeStore";

const session = vi.hoisted(() => ({ token: null as string | null }));
vi.mock("@/lib/runtime", () => ({
  signalingChannel: () => session,
}));

const draft = {
  backgroundKind: "solid" as const,
  color: "#123456",
  from: "#112233",
  to: "#223344",
  angle: 135,
  overlay: 0,
  blur: 0,
  fit: "cover" as const,
  position: "center",
  palette: DEFAULT_PALETTE,
  soundPackId: null,
  soundOverrides: {},
};

describe("theme store modal", () => {
  beforeEach(async () => {
    localStorage.clear();
    session.token = null;
    useCall.setState({ profile: null, mode: "local" });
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
      pendingDeletes: [],
      ownerId: null,
      accountBusy: false,
      accountError: null,
    });
    await useTheme.getState().load();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 404,
        json: async () => ({}),
      })),
    );
  });

  it("shows the tabs and creates a theme from scratch", async () => {
    render(<ThemeStore open onClose={() => {}} />);
    expect(screen.getByTestId("theme-store")).toBeInTheDocument();
    expect(screen.getByTestId("theme-tab-mine")).toBeInTheDocument();
    expect(screen.getByTestId("theme-tab-server")).toBeInTheDocument();
    expect(screen.getByTestId("theme-tab-packs")).toBeInTheDocument();
    expect(screen.getByTestId("theme-tab-presets")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("theme-new"));
    await userEvent.type(screen.getByTestId("theme-name"), "Blue");
    await userEvent.click(screen.getByTestId("theme-save"));

    expect(useTheme.getState().themes).toHaveLength(1);
    expect(useTheme.getState().themes[0]?.name).toBe("Blue");
  });


  it("highlights the VS Code extension download", () => {
    render(<ThemeStore open onClose={() => {}} />);
    const banner = screen.getByTestId("theme-store-vscode");
    expect(banner).toBeInTheDocument();
    expect(
      within(banner).getByText("Extensão para VS Code"),
    ).toBeInTheDocument();
    const link = screen.getByTestId("theme-store-vscode-download");
    expect(link).toHaveAttribute(
      "href",
      "https://github.com/team-vertice/vertice-releases/releases/latest/download/vertice-themes-1.0.0.vsix",
    );
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("keeps account themes in their own tab", async () => {
    useCall.setState({ profile: { id: "user-a" } as never, mode: "local" });
    useTheme.setState({
      accountThemes: [
        {
          id: "remote-account",
          name: "Account Theme",
          origin: "account",
          background: { kind: "solid", color: "#112233" },
          overlay: 0,
          blur: 0,
          fit: "cover",
          position: "center",
          soundOverrides: {},
          sync: { state: "downloaded", remoteId: "remote-account" },
        },
      ],
    });
    render(<ThemeStore open onClose={() => {}} />);
    expect(screen.getByTestId("theme-tab-account")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("theme-tab-account"));
    expect(screen.getByText("Account Theme")).toBeInTheDocument();
    expect(screen.queryByText("Account Theme")).toBeInTheDocument();
  });

  it("applies a preset from the presets tab", async () => {
    render(<ThemeStore open onClose={() => {}} />);
    fireEvent.click(screen.getByTestId("theme-tab-presets"));
    const cards = screen.getAllByText("Nuuvia");
    expect(cards.length).toBeGreaterThan(0);
    const applyButtons = screen.getAllByRole("button", { name: /aplicar|apply|aplicar/i });
    const first = applyButtons[0];
    expect(first).toBeTruthy();
    if (first) fireEvent.click(first);
    expect(useTheme.getState().activeId).toBe("preset-nuuvia");
  });

  it("applies the selected preset variant and restores the selection on reopen", async () => {
    const view = render(<ThemeStore open onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("theme-tab-presets"));
    const variant = screen.getByRole("combobox", { name: /Aero 7/ });
    await userEvent.selectOptions(variant, "preset-aero7--pink");
    expect(useTheme.getState().activeId).toBe("preset-vertice");
    const card = variant.closest("article")!;
    await userEvent.click(
      within(card).getByRole("button", { name: /aplicar|apply/i }),
    );
    expect(useTheme.getState().activeId).toBe("preset-aero7--pink");
    expect(document.documentElement.dataset.themeColorway).toBe("pink");

    view.unmount();
    render(<ThemeStore open onClose={() => {}} />);
    await userEvent.click(screen.getByTestId("theme-tab-presets"));
    expect(screen.getByRole("combobox", { name: /Aero 7/ })).toHaveValue(
      "preset-aero7--pink",
    );
  });

  it("confirms when a theme is duplicated", async () => {
    await useTheme.getState().saveTheme({ ...draft, name: "Blue" });
    render(<ThemeStore open onClose={() => {}} />);
    const card = screen.getByText("Blue").closest("article")!;

    await userEvent.click(
      within(card).getByRole("button", {
        name: /mais ações|more actions|más acciones/i,
      }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: /duplicar|duplicate/i }),
    );

    expect(await screen.findByTestId("theme-notice")).toHaveTextContent(
      /duplicad|duplicated/i,
    );
    expect(useTheme.getState().themes).toHaveLength(2);
  });

  it("shows progress and confirmation while saving to the account", async () => {
    session.token = "token";
    useCall.setState({ profile: { id: "user-a" } as never, mode: "local" });
    await useTheme.getState().setOwner("user-a");
    const theme = await useTheme.getState().saveTheme({ ...draft, name: "Blue" });
    const remote = {
      id: "remote-blue",
      name: "Blue",
      origin: "account",
      background: { kind: "solid", color: "#123456" },
      overlay: 0,
      blur: 0,
      fit: "cover",
      position: "center",
      palette: DEFAULT_PALETTE,
      soundOverrides: {},
      sync: { state: "synced", remoteId: "remote-blue", version: 1 },
    };
    let finish!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (
          /\/api\/themes(\?|$)/.test(url) &&
          (init?.method ?? "GET") === "GET"
        )
          return {
            ok: true,
            status: 200,
            json: async () => ({ themes: [], packs: [] }),
          };
        return pending;
      }),
    );
    render(<ThemeStore open onClose={() => {}} />);
    const card = screen.getByText("Blue").closest("article")!;

    await userEvent.click(
      within(card).getByRole("button", {
        name: /mais ações|more actions|más acciones/i,
      }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", {
        name: /enviar para a conta|save to account|guardar en la cuenta/i,
      }),
    );
    expect(await screen.findByTestId("theme-notice")).toHaveTextContent(
      /enviando|saving|guardando/i,
    );

    finish({
      ok: true,
      status: 201,
      json: async () => ({ theme: remote }),
    });
    expect(await screen.findByTestId("theme-notice")).toHaveTextContent(
      /enviado para a conta|saved to your account|guardado en la cuenta/i,
    );
    expect(useTheme.getState().accountThemes).toHaveLength(1);
    expect(useTheme.getState().themes[0]?.id).toBe(theme.id);
  });
});
