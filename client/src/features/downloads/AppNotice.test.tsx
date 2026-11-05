import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AvisoDoApp } from "./AppNotice";

const links = [
  { id: "windows", sistema: "windows", rotulo: "Windows", url: "https://baixar.exemplo/vertice.exe" },
  { id: "linux-deb", sistema: "linux", rotulo: "Linux (.deb)", url: "https://baixar.exemplo/vertice.deb" },
  { id: "linux-appimage", sistema: "linux", rotulo: "Linux (AppImage)", url: "https://baixar.exemplo/vertice.AppImage" },
  { id: "macos", sistema: "macos", rotulo: "macOS", url: "https://baixar.exemplo/vertice.dmg" },
  {
    id: "android",
    sistema: "android",
    rotulo: "Android (APK)",
    versao: "2.7.0",
    url: "https://baixar.exemplo/vertice.apk",
  },
];

const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140";
const LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Firefox/130";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/140 Mobile";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari";

const comNavegador = (userAgent: string) =>
  Object.defineProperty(navigator, "userAgent", { value: userAgent, configurable: true });
const servidorCom = (data: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(data))));
const montar = async (props: Parameters<typeof AvisoDoApp>[0] = {}) => {
  const resultado = render(<AvisoDoApp servidor={() => "https://vertice.exemplo"} {...props} />);
  await act(async () => {});
  return resultado;
};

describe("notice to download the app", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
    vi.unstubAllGlobals();
    document.body.classList.remove("com-aviso-do-app");
  });

  it("in the browser, it comes with the download of the person's system", async () => {
    comNavegador(WINDOWS);
    servidorCom({ versao: null, links });
    await montar();
    expect(screen.getByTestId("aviso-do-app")).toBeInTheDocument();
    expect((screen.getByTestId("aviso-sistema") as HTMLSelectElement).value).toBe("windows");
    expect(screen.getByTestId("aviso-baixar")).toHaveAttribute("href", "https://baixar.exemplo/vertice.exe");
    expect(document.body.classList.contains("com-aviso-do-app")).toBe(true);
  });

  it("changing the system changes the link; in Linux the.deb comes first", async () => {
    comNavegador(LINUX);
    servidorCom({ versao: null, links });
    await montar();
    expect(screen.getByTestId("aviso-baixar")).toHaveAttribute("href", "https://baixar.exemplo/vertice.deb");
    fireEvent.change(screen.getByTestId("aviso-sistema"), { target: { value: "macos" } });
    expect(screen.getByTestId("aviso-baixar")).toHaveAttribute("href", "https://baixar.exemplo/vertice.dmg");
  });

  it("it can be closed, and then the space you reserved comes back", async () => {
    comNavegador(WINDOWS);
    servidorCom({ versao: null, links });
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    expect(screen.queryByTestId("aviso-do-app")).toBeNull();
    expect(document.body.classList.contains("com-aviso-do-app")).toBe(false);
  });

  it("appears once per session: once viewed, it does not return even if the page is reloaded", async () => {
    comNavegador(WINDOWS);
    servidorCom({ versao: null, links });
    const primeira = await montar();
    expect(screen.getByTestId("aviso-do-app")).toBeInTheDocument();
    primeira.unmount();
    await montar();
    expect(screen.queryByTestId("aviso-do-app")).toBeNull();
  });

  it("Android browser gets the APK", async () => {
    comNavegador(ANDROID);
    servidorCom({ versao: "2.7.0", links });
    await montar();
    expect(screen.getByTestId("aviso-sistema")).toHaveValue("android");
    expect(screen.getByTestId("aviso-baixar")).toHaveAttribute(
      "href",
      "https://baixar.exemplo/vertice.apk",
    );
  });

  it("Android without an APK does not offer a desktop installer", async () => {
    comNavegador(ANDROID);
    servidorCom({
      versao: "2.7.0",
      links: links.filter((item) => item.sistema !== "android"),
    });
    await montar();
    expect(screen.queryByTestId("aviso-do-app")).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it("the native Android app does not invite itself to download", async () => {
    comNavegador(ANDROID);
    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: {},
    });
    servidorCom({ versao: "2.7.0", links });
    await montar();
    expect(screen.queryByTestId("aviso-do-app")).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it("iPhone, server without links or server down: nothing appears, and nothing is spent", async () => {
    comNavegador(IPHONE);
    servidorCom({ versao: null, links });
    await montar();
    expect(screen.queryByTestId("aviso-do-app")).toBeNull();

    comNavegador(WINDOWS);
    servidorCom({ versao: null, links: [] });
    await montar();
    expect(screen.queryByTestId("aviso-do-app")).toBeNull();

    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("fora do ar"); }));
    await montar();
    expect(screen.queryByTestId("aviso-do-app")).toBeNull();
    // None of those times counted as "the person has seen it."
    expect(sessionStorage.length).toBe(0);
  });

  describe("no app desktop", () => {
    const noDesktop = (platform: string) => {
      (window as { vertice?: unknown }).vertice = { desktop: true, platform };
    };

    it("does not invite you to download; only notifies you of the newer version, with the system link", async () => {
      noDesktop("linux");
      servidorCom({ versao: "9.0.0", links });
      await montar({ versaoInstalada: "1.4.3" });
      const notice = screen.getByTestId("aviso-do-app");
      expect(notice).toHaveTextContent("9.0.0");
      expect(notice).toHaveTextContent("1.4.3");
      expect(screen.getByTestId("aviso-baixar")).toHaveAttribute("href", "https://baixar.exemplo/vertice.deb");
    });

    it("compares the desktop link version, even when Android is ahead", async () => {
      noDesktop("linux");
      servidorCom({
        versao: "9.0.0",
        links: [
          { ...links[1], versao: "2.7.0" },
          { ...links[4], versao: "9.0.0" },
        ],
      });
      await montar({ versaoInstalada: "2.7.0" });
      expect(screen.queryByTestId("aviso-do-app")).toBeNull();
    });

    it("in the latest version, nothing appears", async () => {
      noDesktop("win32");
      servidorCom({ versao: "1.4.3", links });
      await montar({ versaoInstalada: "1.4.3" });
      expect(screen.queryByTestId("aviso-do-app")).toBeNull();
      expect(sessionStorage.length).toBe(0);
    });
  });
});
