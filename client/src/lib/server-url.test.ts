import { afterEach, describe, expect, it } from "vitest";
import {
  forgetServer,
  normalizeServerUrl,
  saveServer,
  savedServer,
} from "./server-url";

describe("server URL", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("adds https when the scheme is missing and removes trailing paths", () => {
    expect(normalizeServerUrl("vertice.devcesar.com")).toBe(
      "https://vertice.devcesar.com",
    );
    expect(normalizeServerUrl("https://vertice.devcesar.com/")).toBe(
      "https://vertice.devcesar.com",
    );
    expect(normalizeServerUrl("  http://192.168.0.10:8080/  ")).toBe(
      "http://192.168.0.10:8080",
    );
  });

  it("rejects empty or non-http addresses", () => {
    expect(normalizeServerUrl("")).toBeNull();
    expect(normalizeServerUrl("ftp://vertice.devcesar.com")).toBeNull();
    expect(normalizeServerUrl("https://")).toBeNull();
  });

  it("remembers and forgets the server and its session", () => {
    localStorage.setItem("vertice-sessao", "token");
    saveServer("https://vertice.devcesar.com");
    expect(savedServer()).toBe("https://vertice.devcesar.com");
    expect(localStorage.getItem("vertice-sessao")).toBeNull();

    forgetServer();
    expect(savedServer()).toBeNull();
  });
});
