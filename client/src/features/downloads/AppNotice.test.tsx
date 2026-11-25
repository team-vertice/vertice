import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppNotice } from "./AppNotice";

const links = [
  { id: "windows", sistema: "windows", rotulo: "Windows", url: "https://download.example/vertice.exe" },
  { id: "linux-deb", sistema: "linux", rotulo: "Linux (.deb)", url: "https://download.example/vertice.deb" },
  { id: "linux-appimage", sistema: "linux", rotulo: "Linux (AppImage)", url: "https://download.example/vertice.AppImage" },
  { id: "macos", sistema: "macos", rotulo: "macOS", url: "https://download.example/vertice.dmg" },
  {
    id: "android",
    sistema: "android",
    rotulo: "Android (APK)",
    versao: "2.7.0",
    url: "https://download.example/vertice.apk",
  },
];

const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140";
const LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Firefox/130";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/140 Mobile";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari";

const withBrowser = (userAgent: string) =>
  Object.defineProperty(navigator, "userAgent", { value: userAgent, configurable: true });
const serverWith = (data: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(data))));
const mount = async (props: Parameters<typeof AppNotice>[0] = {}) => {
  const result = render(<AppNotice server={() => "https://vertice.example"} {...props} />);
  await act(async () => {});
  return result;
};

describe("notice to download the app", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
    vi.unstubAllGlobals();
    document.body.classList.remove("with-app-notice");
  });

  it("in the browser, it comes with the download of the person's system", async () => {
    withBrowser(WINDOWS);
    serverWith({ versao: null, links });
    await mount();
    expect(screen.getByTestId("app-notice")).toBeInTheDocument();
    expect((screen.getByTestId("app-notice-system") as HTMLSelectElement).value).toBe("windows");
    expect(screen.getByTestId("app-notice-download")).toHaveAttribute("href", "https://download.example/vertice.exe");
    expect(document.body.classList.contains("with-app-notice")).toBe(true);
  });

  it("changing the system changes the link; in Linux the .deb comes first", async () => {
    withBrowser(LINUX);
    serverWith({ versao: null, links });
    await mount();
    expect(screen.getByTestId("app-notice-download")).toHaveAttribute("href", "https://download.example/vertice.deb");
    fireEvent.change(screen.getByTestId("app-notice-system"), { target: { value: "macos" } });
    expect(screen.getByTestId("app-notice-download")).toHaveAttribute("href", "https://download.example/vertice.dmg");
  });

  it("can be closed, and then the reserved space comes back", async () => {
    withBrowser(WINDOWS);
    serverWith({ versao: null, links });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    expect(screen.queryByTestId("app-notice")).toBeNull();
    expect(document.body.classList.contains("with-app-notice")).toBe(false);
  });

  it("appears once per session: once viewed, it does not return even if the page is reloaded", async () => {
    withBrowser(WINDOWS);
    serverWith({ versao: null, links });
    const first = await mount();
    expect(screen.getByTestId("app-notice")).toBeInTheDocument();
    first.unmount();
    await mount();
    expect(screen.queryByTestId("app-notice")).toBeNull();
  });

  it("Android browser gets the APK", async () => {
    withBrowser(ANDROID);
    serverWith({ versao: "2.7.0", links });
    await mount();
    expect(screen.getByTestId("app-notice-system")).toHaveValue("android");
    expect(screen.getByTestId("app-notice-download")).toHaveAttribute(
      "href",
      "https://download.example/vertice.apk",
    );
  });

  it("Android without an APK does not offer a desktop installer", async () => {
    withBrowser(ANDROID);
    serverWith({
      versao: "2.7.0",
      links: links.filter((item) => item.sistema !== "android"),
    });
    await mount();
    expect(screen.queryByTestId("app-notice")).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it("the native Android app does not invite itself to download", async () => {
    withBrowser(ANDROID);
    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: {},
    });
    serverWith({ versao: "2.7.0", links });
    await mount();
    expect(screen.queryByTestId("app-notice")).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it("iPhone, server without links or server down: nothing appears, and nothing is spent", async () => {
    withBrowser(IPHONE);
    serverWith({ versao: null, links });
    await mount();
    expect(screen.queryByTestId("app-notice")).toBeNull();

    withBrowser(WINDOWS);
    serverWith({ versao: null, links: [] });
    await mount();
    expect(screen.queryByTestId("app-notice")).toBeNull();

    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    await mount();
    expect(screen.queryByTestId("app-notice")).toBeNull();
    // None of those times counted as "the person has seen it."
    expect(sessionStorage.length).toBe(0);
  });

  describe("inside Electron", () => {
    const onDesktop = (platform: string) => {
      (window as { vertice?: unknown }).vertice = { desktop: true, platform };
    };

    it("never shows the web download invite", async () => {
      onDesktop("win32");
      serverWith({ versao: "9.0.0", links });
      await mount();
      expect(screen.queryByTestId("app-notice")).toBeNull();
      expect(sessionStorage.length).toBe(0);
    });

    it("also hides when the preload did not expose the bridge (Electron UA)", async () => {
      withBrowser(WINDOWS + " Electron/38.8.6");
      serverWith({ versao: null, links });
      await mount();
      expect(screen.queryByTestId("app-notice")).toBeNull();
    });
  });
});
