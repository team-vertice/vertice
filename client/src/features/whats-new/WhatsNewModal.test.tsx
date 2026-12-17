import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STORAGE, VERSION } from "@/config";
import { openWhatsNew } from "./open";
import { WhatsNewModal } from "./WhatsNewModal";

function mockFetch(handler: (url: string) => unknown | string | undefined) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url =
      typeof input === "string"
        ? input
        : String((input as Request).url ?? input);
    const value = handler(url);
    if (value === undefined) return { ok: false, status: 404 } as Response;
    if (typeof value === "string")
      return { ok: true, status: 200, text: async () => value } as Response;
    return { ok: true, status: 200, json: async () => value } as Response;
  });
}

describe("what's new modal", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE.whatsNewSeen);
  });

  it("appears once per release version and remembers when dismissed", async () => {
    mockFetch(() => []);
    localStorage.removeItem(STORAGE.whatsNewSeen);
    const first = render(<WhatsNewModal />);
    expect(await screen.findByTestId("whats-new-modal")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Entendi|Got it|Entendido/ }),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("whats-new-modal")).not.toBeInTheDocument(),
    );
    expect(localStorage.getItem(STORAGE.whatsNewSeen)).toBe(VERSION);
    first.unmount();

    render(<WhatsNewModal />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByTestId("whats-new-modal")).not.toBeInTheDocument();
  });

  it("stays hidden automatically when the installed version was already seen", async () => {
    mockFetch(() => []);
    localStorage.setItem(STORAGE.whatsNewSeen, VERSION);
    render(<WhatsNewModal />);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByTestId("whats-new-modal")).not.toBeInTheDocument();
  });

  it("opens automatically after a minor release", async () => {
    mockFetch(() => []);
    localStorage.setItem(STORAGE.whatsNewSeen, "2.13.0");
    render(<WhatsNewModal />);
    expect(await screen.findByTestId("whats-new-modal")).toBeInTheDocument();
  });

  it("opens manually from the web top bar", async () => {
    mockFetch(() => []);
    localStorage.setItem(STORAGE.whatsNewSeen, VERSION);
    render(<WhatsNewModal />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByTestId("whats-new-modal")).not.toBeInTheDocument();
    act(() => openWhatsNew());
    expect(await screen.findByTestId("whats-new-modal")).toBeInTheDocument();
  });

  it("shows the info-release.yml asset and previous releases below", async () => {
    const releases = [
      {
        tag_name: `v${VERSION}`,
        name: `Vértice ${VERSION}`,
        body: "- TEXTO TECNICO",
        published_at: "2026-12-14T12:00:00Z",
        assets: [
          {
            name: "info-release.yml",
            browser_download_url: "https://example.test/info-current.yml",
          },
        ],
      },
      {
        tag_name: "v2.14.2",
        name: "Vértice 2.14.2",
        body: "- TECNICO ANTERIOR",
        published_at: "2026-11-20T12:00:00Z",
        assets: [
          {
            name: "info-release.yml",
            browser_download_url: "https://example.test/info-previous.yml",
          },
        ],
      },
    ];
    mockFetch((url) => {
      if (url.includes("/releases?per_page=")) return releases;
      if (url.endsWith("info-current.yml"))
        return `version: ${VERSION}\npt:\n  - Nota humana vinda do GitHub\n`;
      if (url.endsWith("info-previous.yml"))
        return "version: 2.14.2\npt:\n  - Nota humana anterior\n";
      return undefined;
    });
    localStorage.removeItem(STORAGE.whatsNewSeen);
    render(<WhatsNewModal />);
    expect(
      await screen.findByText("Nota humana vinda do GitHub"),
    ).toBeInTheDocument();
    expect(screen.getByText("Versões anteriores")).toBeInTheDocument();
    expect(screen.getByText("2.14.2")).toBeInTheDocument();
    expect(screen.getByText("Nota humana anterior")).toBeInTheDocument();
    expect(screen.queryByText("TEXTO TECNICO")).not.toBeInTheDocument();
  });
});
