import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChat } from "@/stores/chat";
import { ChatWindow } from "./ChatWindow";

vi.mock("@/lib/chat/client", () => ({
  pin: vi.fn(),
  sendText: vi.fn(),
  uploadFile: vi.fn(),
  loadOlder: vi.fn(),
  closeChat: vi.fn(),
  fileUrl: (url: string) => url,
}));

/**
 * A false child window: own document, listeners and close().
 */
function fakeWindow() {
  const doc = document.implementation.createHTMLDocument("filha");
  const ouvintes = new Map<string, () => void>();
  return {
    document: doc,
    closed: false,
    close: vi.fn(function (this: { closed: boolean }) {
      this.closed = true;
    }),
    focus: vi.fn(),
    addEventListener: (kind: string, f: () => void) => ouvintes.set(kind, f),
    removeEventListener: (kind: string) => ouvintes.delete(kind),
    disparar: (kind: string) => ouvintes.get(kind)?.(),
  };
}

describe("chat window highlighted", () => {
  let filha: ReturnType<typeof fakeWindow>;
  beforeEach(() => {
    filha = fakeWindow();
    vi.spyOn(window, "open").mockReturnValue(filha as unknown as Window);
    useChat.getState().joinRoom("PATIO");
    useChat.getState().detach();
  });
  afterEach(() => vi.restoreAllMocks());

  it("opens its own window and draws the chat in it, using the app's styles", () => {
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = ".x{}";
    render(<ChatWindow />);
    expect(window.open).toHaveBeenCalledWith("", "vertice-chat", expect.any(String));
    expect(filha.document.querySelector('[data-testid="chat-drawer"]')).toBeTruthy();
    expect(filha.document.head.querySelector("style")?.textContent).toBe(".x{}");
    style.remove();
  });

  it("mirrors the current theme and follows changes in an open window", async () => {
    const root = document.documentElement;
    const style = root.getAttribute("style");
    const profile = root.getAttribute("data-theme-profile");
    try {
      root.dataset.themeProfile = "retro95";
      root.style.setProperty("--panel", "#ddeedd");
      render(<ChatWindow />);
      const childRoot = filha.document.documentElement;
      expect(childRoot.dataset.themeProfile).toBe("retro95");
      expect(childRoot.style.getPropertyValue("--panel")).toBe("#ddeedd");

      root.dataset.themeProfile = "mac-classic";
      root.style.setProperty("--panel", "#eeeeee");
      await waitFor(() => expect(childRoot.dataset.themeProfile).toBe("mac-classic"));
      expect(childRoot.style.getPropertyValue("--panel")).toBe("#eeeeee");

      delete root.dataset.themeProfile;
      await waitFor(() => expect(childRoot.dataset.themeProfile).toBeUndefined());
    } finally {
      if (profile === null) root.removeAttribute("data-theme-profile");
      else root.setAttribute("data-theme-profile", profile);
      if (style === null) root.removeAttribute("style");
      else root.setAttribute("style", style);
    }
  });

  it("closing the window returns the chat to the app", () => {
    render(<ChatWindow />);
    act(() => filha.disparar("pagehide"));
    expect(useChat.getState().detached).toBe(false);
  });

  it("collect via the app closes the window", () => {
    render(<ChatWindow />);
    act(() => useChat.getState().collapse());
    expect(filha.close).toHaveBeenCalled();
  });

  it("window blocked: the chat remains in the app and a notice explains", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    render(<ChatWindow />);
    expect(useChat.getState().detached).toBe(false);
    expect(useChat.getState().notice).toMatch(/janela/);
  });
});
